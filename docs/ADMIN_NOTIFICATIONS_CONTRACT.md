# Admin In-App Notifications & Daily Unread Digest — Contract

Status: **Requested by frontend (olive admin)**. When this is done, please send back a `FRONTEND_ADMIN_NOTIFICATIONS_GUIDE.md` (see the last section).

## Goal

Admin users need to find out when something is assigned to them without opening the relevant tab.

1. When an admin assigns a pastoral check-in to another admin user, that user gets an **in-app notification**. No email is sent at this point.
2. Once a day, every admin user who still has **any** unread notifications gets **one email**. It gives the total unread count and a link to log in.

The olive Topbar already has a notification bell (badge plus dropdown) waiting for these endpoints.

## Decisions already made

| Topic | Decision |
|---|---|
| Delivery when assigned | In-app only. No email, no push. |
| Digest frequency | At most **one email per user per day**. |
| Digest content | Only the **total unread count** plus a login link. No per-item list. |
| Re-sending | If notifications are still unread the next day, send again. A notification does **not** stop counting after it has appeared in one email. |
| Scheduling | Runs from the existing external **`POST /push/tick`** (same `CRON_SECRET`). No new cron job, no in-process `@Cron`. |
| Timezone | `Africa/Lagos`, using the existing `getLagosTimeParts` helpers. |

## 1. Data model

```prisma
model AdminNotification {
  id         String    @id @default(uuid())
  churchId   String    @map("church_id")
  userId     String    @map("user_id")              // recipient
  actorId    String?   @map("actor_id")             // user who caused it (null = system)
  type       String    @db.VarChar(50)              // see "Notification types"
  title      String    @db.VarChar(150)
  body       String?   @db.VarChar(300)
  entityType String?   @map("entity_type") @db.VarChar(30)  // e.g. "CHECK_IN"
  entityId   String?   @map("entity_id")
  personId   String?   @map("person_id")            // member the item is about, if any
  readAt     DateTime? @map("read_at")
  createdAt  DateTime  @default(now()) @map("created_at")

  church Church @relation(fields: [churchId], references: [id], onDelete: Cascade)
  user   User   @relation("AdminNotificationRecipient", fields: [userId], references: [id], onDelete: Cascade)
  actor  User?  @relation("AdminNotificationActor", fields: [actorId], references: [id], onDelete: SetNull)

  @@index([userId, readAt])
  @@index([userId, createdAt])
  @@map("admin_notifications")
}

model AdminNotificationDigest {
  id          String   @id @default(uuid())
  userId      String   @map("user_id")
  digestDate  String   @map("digest_date") @db.VarChar(10)  // Lagos date, YYYY-MM-DD
  unreadCount Int      @map("unread_count")
  sentAt      DateTime @default(now()) @map("sent_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, digestDate])   // the "one email per day" guarantee
  @@map("admin_notification_digests")
}
```

Notes:
- The frontend builds the URL from `entityType` / `entityId` / `personId`. Please **don't** store frontend routes in the database.
- Optional, but nice to have: `User.notificationDigestEnabled Boolean @default(true)` so a user can opt out of the email. If you add it, also expose it on the profile update endpoint and mention it in the guide.

## 2. Notification types (v1)

| `type` | Fired when | Recipient | Title / body (suggested) |
|---|---|---|---|
| `CHECK_IN_ASSIGNED` | `PastoralCheckIn` is created with `assignedToId`, **or** updated so that `assignedToId` changes to a new non-null user | the new assignee | Title: "New follow-up assigned". Body: "{actorName} assigned you to follow up with {personName}" (add the reason label if it's handy) |

Rules:
- **Do not notify** when `actorId === assignedToId` (someone assigning themselves).
- **Do not notify** on updates where `assignedToId` didn't change.
- `entityType = "CHECK_IN"`, `entityId = checkIn.id`, `personId = checkIn.personId`.
- `CheckInsService.update()` currently doesn't receive the acting user. The controller needs to pass `user.id` through, as `create()` already does.
- A failure to create the notification must **not** fail the check-in request. Log it and carry on.
- Put this behind `AdminNotificationsService.notify(...)` so more types can be added later. Reassignment ("CHECK_IN_UNASSIGNED" for the previous assignee) is out of scope for v1.

## 3. REST endpoints

Base: `/api/v1/admin-notifications`. Every endpoint is **scoped to the authenticated user** (`@CurrentUser()`), and every role that can sign in to the admin app can use it. A user can never read or change another user's notifications. Responses use the standard envelope (`success`, `data`, `message`, `meta`).

### `GET /admin-notifications`
Query: `page` (default 1), `limit` (default 20, max 50), `unreadOnly` (boolean, default false).

```json
{
  "success": true,
  "data": [
    {
      "id": "uuid",
      "type": "CHECK_IN_ASSIGNED",
      "title": "New follow-up assigned",
      "body": "Ada Obi assigned you to follow up with John Doe",
      "entityType": "CHECK_IN",
      "entityId": "uuid",
      "personId": "uuid",
      "actor": { "id": "uuid", "firstName": "Ada", "lastName": "Obi" },
      "readAt": null,
      "createdAt": "2026-12-16T10:15:00.000Z"
    }
  ],
  "meta": { "total": 42, "page": 1, "limit": 20, "totalPages": 3 }
}
```
Sort order is `createdAt` descending.

### `GET /admin-notifications/unread-count`
```json
{ "success": true, "data": { "count": 3 } }
```
The bell polls this about every 60s and again when the window regains focus. Keep it to a single indexed `count`. If the global throttler would trip on that polling, exempt this endpoint or raise its limit.

### `PATCH /admin-notifications/:id/read`
Marks one notification as read. It's idempotent: if `readAt` is already set, keep the original value. If the notification belongs to someone else, return `404`, not `403`. Returns the updated item.

### `PATCH /admin-notifications/read-all`
Marks all of the current user's unread notifications as read.
```json
{ "success": true, "data": { "updated": 3 } }
```

## 4. Daily unread digest (inside `POST /push/tick`)

Add this as a step in `PushTickService.processTick()`, or a service it calls:

1. Calculate the Lagos date and time for `now`.
2. If the Lagos time is **before `ADMIN_DIGEST_HOUR`** (env, default `18`, meaning 6 PM Lagos), skip the digest on this tick.
3. Otherwise, find recipients:
   - users with `isActive = true` and `emailStatus` deliverable (not bounced or complained), who haven't opted out (if the opt-out flag exists)
   - who have **at least one** `AdminNotification` with `readAt IS NULL`
   - and who have **no** `AdminNotificationDigest` row for today's Lagos date.
4. For each recipient, **first claim** today's slot by inserting `AdminNotificationDigest { userId, digestDate, unreadCount }`. Treat a `P2002` unique violation as "already sent" and skip that user. This is the same claim pattern `NotificationLog` uses for push. Then send the email.
5. Run the sending in the background (`setImmediate`, as `dispatchClaimed` does) so the tick response stays fast. One user's failure must not stop the others.

The window deliberately runs from `ADMIN_DIGEST_HOUR` until midnight, rather than ±10 minutes. If a tick is missed, a later tick the same evening still sends that day's digest, and the unique key prevents duplicates.

If sending fails after the claim, log it. Retrying the same day isn't required for v1, but mention in the guide if you do retry.

`unreadCount` is the **total** number of unread notifications at send time, of any age.

### Email
- New template `admin-unread-digest.template.tsx`, styled like `admin-welcome` and `bounce-admin-alert`.
- Subject: `You have {N} unread notification{s}`.
- Body: greet by first name, one sentence giving the count, and a button **"Log in to view"** linking to `LOGIN_URL`. The church name goes in the header and footer as in the other admin templates.
- No list of items, no member names. Member data should not leave the app.
- Add `sendAdminUnreadDigest(data)` to `IEmailService`, with both the Resend and console providers implementing it.
- Log the send to `EmailSendLog` with `emailType: 'ADMIN_UNREAD_DIGEST'` and `userId` set.

### Tick response
You may add a field to the tick response, e.g. `digestsClaimed: number`. Don't change or remove the existing `claimed` / `at` fields.

## 5. Config

| Env | Default | Purpose |
|---|---|---|
| `ADMIN_DIGEST_HOUR` | `18` | Lagos hour (0–23) from which the daily digest may be sent |
| `LOGIN_URL` | existing | Link in the digest email |
| `CRON_SECRET` | existing | Already protects `/push/tick` |

Add `ADMIN_DIGEST_HOUR` to `env.validation.ts` and `.env.example`.

## 6. Tests we'd like to see

- Assignment: notifies on create with an assignee, and on reassignment. Does **not** notify on self-assignment, on an unchanged assignee, or when the assignee is cleared.
- Endpoints: a user can't read or mark another user's notifications; `unread-count` is correct; `read-all` only touches the caller's rows.
- Digest:
  - nothing is sent before `ADMIN_DIGEST_HOUR`
  - exactly one email per user per Lagos day across repeated ticks
  - the user is emailed again the next day if items are still unread
  - users with 0 unread, inactive users and bounced users are skipped
  - the email shows the total unread count.

## 7. Out of scope for v1

Realtime delivery (websockets/SSE), push notifications to admins, per-type preferences, other notification types, and retention cleanup. A future job could delete read notifications older than 90 days; flag it if you think it's needed now.

## 8. What we need back: `FRONTEND_ADMIN_NOTIFICATIONS_GUIDE.md`

Please include:
- The final endpoint list with real request and response examples, including any differences from this contract.
- Final enum or string values for `type` and `entityType`.
- How to trigger and test the digest locally: the curl for `/push/tick` with the secret, and how to make it fire before `ADMIN_DIGEST_HOUR` (e.g. setting the env var).
- Migration name and any new env vars.
- Whether the opt-out flag was added, and how to update it.
