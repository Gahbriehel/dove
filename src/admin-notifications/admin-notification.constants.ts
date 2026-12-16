/** Notification `type` values. Stored as strings so new types need no migration. */
export const AdminNotificationType = {
  CHECK_IN_ASSIGNED: 'CHECK_IN_ASSIGNED',
} as const;
export type AdminNotificationType =
  (typeof AdminNotificationType)[keyof typeof AdminNotificationType];

/** Notification `entityType` values. The frontend builds links from these. */
export const AdminNotificationEntityType = {
  CHECK_IN: 'CHECK_IN',
} as const;
export type AdminNotificationEntityType =
  (typeof AdminNotificationEntityType)[keyof typeof AdminNotificationEntityType];
