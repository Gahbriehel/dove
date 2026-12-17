# Admin Notifications Frontend Guide — Bell, Unread Count & Daily Digest

This guide covers the Topbar notification bell in olive admin: listing a user's in-app notifications, the unread badge, marking items read, and the daily digest email opt-out. It is the response to [ADMIN_NOTIFICATIONS_CONTRACT.md](./ADMIN_NOTIFICATIONS_CONTRACT.md).

**Roles**: every role that can sign in to olive admin (`SUPER_ADMIN`, `ADMIN`, `COORDINATOR`, `REGISTRATION_DESK`). Auth and base URL work as described in [FRONTEND_ADMIN_GUIDE.md](./FRONTEND_ADMIN_GUIDE.md#1-authentication--base-setup). Member (PWA) tokens are rejected.

Every endpoint is scoped to the signed-in user. There is no way to read or change another user's notifications.

---

## Differences from the contract

| Contract | Actual | Why |
|---|---|---|
| List response is `data: [...]` with a top-level `meta` | `data: { items: [...], meta: {...} }` | Matches every other paginated endpoint in the API (check-ins, outreach, confessions). The response wrapper has no top-level `meta`. |
| Envelope fields `success`, `data`, `message`, `meta` | `success`, `message`, `data`, `timestamp` | This is the standard envelope used everywhere. |
| Opt-out exposed on "the profile update endpoint" | `GET/PATCH /admin-notifications/preferences` | There is no self-service profile update endpoint for admin users. |
| Throttler exemption for `unread-count` | Not needed | There is no global rate limiter; polling every 60s is fine. |

Everything else matches the contract.

---

## 1. Endpoints

Base path: `/api/v1/admin-notifications`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/admin-notifications` | List notifications (paginated) |
| `GET` | `/admin-notifications/unread-count` | Badge count |
| `PATCH` | `/admin-notifications/:id/read` | Mark one read |
| `PATCH` | `/admin-notifications/read-all` | Mark all read |
| `GET` | `/admin-notifications/preferences` | Get digest email preference |
| `PATCH` | `/admin-notifications/preferences` | Update digest email preference |

### `GET /admin-notifications`

| Query | Type | Default | Notes |
|---|---|---|---|
| `page` | integer ≥ 1 | `1` | |
| `limit` | integer 1–50 | `20` | Values above 50 return `400`. |
| `unreadOnly` | `true` \| `false` | `false` | |

Sorted by `createdAt`, newest first.

```json
{
  "success": true,
  "message": "Notifications retrieved successfully",
  "data": {
    "items": [
      {
        "id": "8f0c2c1e-6a4e-4a43-9b8b-3c1f7e0d2a11",
        "type": "CHECK_IN_ASSIGNED",
        "title": "New follow-up assigned",
        "body": "Ada Obi assigned you to follow up with John Doe (Illness)",
        "entityType": "CHECK_IN",
        "entityId": "4b7d9f60-2c1a-4f0e-8d3b-6a5e1c9f0b22",
        "personId": "c3e1a7b2-9d4f-4e6a-b8c0-1f2d3e4a5b66",
        "readAt": null,
        "createdAt": "2026-12-16T10:15:00.000Z",
        "actor": {
          "id": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
          "firstName": "Ada",
          "lastName": "Obi"
        }
      }
    ],
    "meta": { "total": 42, "page": 1, "limit": 20, "totalPages": 3 }
  },
  "timestamp": "2026-12-16T10:20:00.000Z"
}
```

`actor` is `null` for system notifications, or if the user who caused it has since been deleted. `body`, `entityType`, `entityId` and `personId` can be `null`. `totalPages` is at least `1`, even when there are no items.

### `GET /admin-notifications/unread-count`

```json
{
  "success": true,
  "message": "Unread count retrieved successfully",
  "data": { "count": 3 },
  "timestamp": "2026-12-16T10:20:00.000Z"
}
```

This is a single indexed count, so polling every ~60s and on window focus is fine.

### `PATCH /admin-notifications/:id/read`

No body. Returns the updated notification, in the same shape as a list item.

- Idempotent: if it is already read, the original `readAt` is kept and returned.
- `404` if the notification doesn't exist **or belongs to another user**.

```json
{
  "success": true,
  "message": "Notification marked as read",
  "data": {
    "id": "8f0c2c1e-6a4e-4a43-9b8b-3c1f7e0d2a11",
    "type": "CHECK_IN_ASSIGNED",
    "title": "New follow-up assigned",
    "body": "Ada Obi assigned you to follow up with John Doe (Illness)",
    "entityType": "CHECK_IN",
    "entityId": "4b7d9f60-2c1a-4f0e-8d3b-6a5e1c9f0b22",
    "personId": "c3e1a7b2-9d4f-4e6a-b8c0-1f2d3e4a5b66",
    "readAt": "2026-12-16T10:21:04.512Z",
    "createdAt": "2026-12-16T10:15:00.000Z",
    "actor": { "id": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", "firstName": "Ada", "lastName": "Obi" }
  },
  "timestamp": "2026-12-16T10:21:04.530Z"
}
```

### `PATCH /admin-notifications/read-all`

No body. Marks all of the caller's unread notifications as read.

```json
{
  "success": true,
  "message": "All notifications marked as read",
  "data": { "updated": 3 },
  "timestamp": "2026-12-16T10:22:00.000Z"
}
```

### `GET /admin-notifications/preferences`

```json
{
  "success": true,
  "message": "Notification preferences retrieved successfully",
  "data": { "digestEmailEnabled": true },
  "timestamp": "2026-12-16T10:22:00.000Z"
}
```

### `PATCH /admin-notifications/preferences`

```json
{ "digestEmailEnabled": false }
```

`digestEmailEnabled` is required and must be a boolean. Response has the same shape as `GET`. Turning it off only stops the daily email. In-app notifications and the bell are not affected. New users default to `true`.

---

## 2. Values

### `type`

| Value | Fired when | Recipient |
|---|---|---|
| `CHECK_IN_ASSIGNED` | A pastoral check-in is created with an assignee, or updated so its assignee changes to a different user | The new assignee |

No notification is created when someone assigns a check-in to themselves, when an update leaves the assignee unchanged, or when the assignee is cleared. The previous assignee is not notified on reassignment (out of scope for v1).

Treat `type` as an open string set. More types will be added later, so render unknown types with their `title`/`body` and no deep link.

### `entityType`

| Value | `entityId` is | Suggested link |
|---|---|---|
| `CHECK_IN` | `PastoralCheckIn.id` | The check-in, or the member's profile via `personId` |

---

## 3. Daily digest email

Once a day, every active admin user with **at least one** unread notification gets one email:

- Subject: `You have {N} unread notification{s}`
- Greets by first name, states the **total** unread count, and has a **Log in to view** button linking to `LOGIN_URL`.
- No item list and no member names.
- Not sent to users who are deactivated, whose email has bounced, been dropped or complained, or who set `digestEmailEnabled: false`.
- Sent again the next day if items are still unread.

Timing: it runs inside the existing `POST /push/tick` cron (every 5 minutes). From `ADMIN_DIGEST_HOUR` (Lagos time, default `18`) until midnight, each tick sends to anyone who hasn't had today's digest yet. With the default, emails go out between about 6:00 and 6:05 PM Lagos.

If sending fails after the day's slot is claimed, it is logged and **not retried that day**. The user gets the next day's digest if items are still unread.

### Testing the digest locally

1. Make sure your user has at least one unread notification: sign in as a second admin user and assign a check-in to your user. Self-assignment doesn't create one.
2. Make the digest fire now by setting the hour to midnight in `.env`, then restart the API:
   ```
   ADMIN_DIGEST_HOUR=0
   ```
3. Call the tick:
   ```bash
   curl -X POST http://localhost:3000/api/v1/push/tick \
     -H "Authorization: Bearer $CRON_SECRET"
   ```
   It returns `202 Accepted`, and the response now includes `digestsClaimed`:
   ```json
   { "success": true, "message": "...", "data": { "claimed": [], "digestsClaimed": 1, "at": "2026-12-16T17:30:00.000Z" }, "timestamp": "..." }
   ```
4. Without `RESEND_API_KEY`, the email is printed to the API console (`[ADMIN UNREAD DIGEST EMAIL DISPATCHED]`) instead of being sent.
5. A second tick the same day returns `digestsClaimed: 0`. To send again, delete today's row for your user from `admin_notification_digests`.

---

## 4. Backend changes

- **Migration**: `20261216120000_add_admin_notifications`. It adds the `admin_notifications` and `admin_notification_digests` tables and `users.notification_digest_enabled` (default `true`).
- **New env var**: `ADMIN_DIGEST_HOUR` (integer 0–23, default `18`). `LOGIN_URL` and `CRON_SECRET` are unchanged.
- **Tick response**: `digestsClaimed: number` was added. `claimed` and `at` are unchanged.
- **Email log**: digests are recorded in `EmailSendLog` with `emailType: 'ADMIN_UNREAD_DIGEST'`.
- **Retention**: read notifications are never deleted in v1. At expected volumes (a handful per admin per week) this is fine for a long time. A cleanup job can be added later if the table grows.
