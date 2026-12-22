export const EMAIL_SERVICE = 'EMAIL_SERVICE';

export interface RegistrationConfirmationEmailData {
  recipientEmail: string;
  recipientName: string;
  eventTitle: string;
  eventDate?: string;
  eventLocation?: string;
  contactEmail?: string;
  contactPhone?: string;
  registrationNumber: string;
  qrToken: string;
  qrCodeDataUrl: string;
  teamName?: string;
  teamColor?: string;
  googleCalendarUrl?: string;
  icsBuffer?: Buffer;
  churchId?: string;
  personId?: string;
  registrationId?: string;
  sentByUserId?: string;
}

export interface AdminWelcomeEmailData {
  recipientEmail: string;
  recipientName: string;
  temporaryPassword: string;
  loginUrl?: string;
  churchName?: string;
  churchId?: string;
  userId?: string;
  sentByUserId?: string;
}

export interface CustomEmailData {
  recipientEmail: string;
  recipientName: string;
  subject: string;
  heading?: string;
  message: string;
  ctaLabel?: string;
  ctaUrl?: string;
  churchName?: string;
  contactEmail?: string;
  contactPhone?: string;
  eventTitle?: string;
  eventDate?: string;
  eventLocation?: string;
  registrationNumber?: string;
  qrCodeDataUrl?: string;
  teamName?: string;
  teamColor?: string;
  imageUrl?: string;
  /** When set, adds List-Unsubscribe headers and a footer link (broadcasts only). */
  unsubscribeUrl?: string;
  emailType?: string;
  churchId?: string;
  personId?: string;
  userId?: string;
  registrationId?: string;
  sentByUserId?: string;
}

export interface BounceAdminAlertEmailData {
  recipientEmail: string;
  bouncedEmail: string;
  eventType: string;
  reason?: string;
  recipientName?: string;
  recipientType?: string;
  churchName?: string;
}

export interface AdminUnreadDigestEmailData {
  recipientEmail: string;
  recipientFirstName: string;
  unreadCount: number;
  loginUrl: string;
  churchName?: string;
  churchId?: string;
  userId?: string;
}

export interface AdminBirthdayDigestPerson {
  name: string;
}

export interface AdminBirthdayDigestEmailData {
  recipientEmail: string;
  recipientFirstName: string;
  /** Birthdays today that have not been greeted yet. */
  today: AdminBirthdayDigestPerson[];
  /** Birthdays tomorrow that have not been greeted yet. */
  tomorrow: AdminBirthdayDigestPerson[];
  /** Birthdays yesterday that were never greeted. */
  missedYesterday: AdminBirthdayDigestPerson[];
  loginUrl: string;
  churchName?: string;
  churchId?: string;
  userId?: string;
}

export interface BatchCustomEmailResult {
  totalTargeted: number;
  totalWithEmail: number;
  totalSent: number;
  totalFailed: number;
  totalOptedOut?: number;
  failedRecipients: Array<{ recipient: string; reason: string }>;
}

export interface IEmailService {
  sendRegistrationConfirmation(
    data: RegistrationConfirmationEmailData,
  ): Promise<void>;
  sendAdminWelcome(data: AdminWelcomeEmailData): Promise<void>;
  sendCustomBroadcast(data: CustomEmailData): Promise<void>;
  sendBatchCustomBroadcast(
    data: CustomEmailData[],
  ): Promise<BatchCustomEmailResult>;
  sendBounceAdminAlert(data: BounceAdminAlertEmailData): Promise<void>;
  /** Throws when the email could not be sent. */
  sendAdminUnreadDigest(data: AdminUnreadDigestEmailData): Promise<void>;
  /** Throws when the email could not be sent. */
  sendAdminBirthdayDigest(data: AdminBirthdayDigestEmailData): Promise<void>;
}

export function adminUnreadDigestSubject(unreadCount: number): string {
  return `You have ${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`;
}

const plural = (n: number) => (n === 1 ? 'birthday' : 'birthdays');

/** Leads with the most urgent section that has anyone in it. */
export function adminBirthdayDigestSubject(counts: {
  today: number;
  tomorrow: number;
  missedYesterday: number;
}): string {
  if (counts.today > 0) {
    return `${counts.today} ${plural(counts.today)} to greet today`;
  }
  if (counts.missedYesterday > 0) {
    return `${counts.missedYesterday} ${plural(counts.missedYesterday)} from yesterday still need a greeting`;
  }
  return `${counts.tomorrow} ${plural(counts.tomorrow)} tomorrow`;
}
