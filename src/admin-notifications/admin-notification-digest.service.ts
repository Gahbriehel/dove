import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailDeliveryStatus } from '@prisma/client';
import {
  EMAIL_SERVICE,
  type IEmailService,
} from '../email/interfaces/email-service.interface';
import { PrismaService } from '../prisma/prisma.service';
import { getLagosTimeParts } from '../push/utils/push-time.util';

interface ClaimedDigest {
  userId: string;
  churchId: string;
  churchName: string;
  email: string;
  firstName: string;
  unreadCount: number;
}

/**
 * Daily "you have N unread notifications" email for admin users, driven by
 * the external `POST /push/tick` cron. From ADMIN_DIGEST_HOUR (Lagos) until
 * midnight, every tick claims today's slot for each eligible user; the unique
 * (userId, digestDate) key guarantees at most one email per user per day.
 */
@Injectable()
export class AdminNotificationDigestService {
  private readonly logger = new Logger(AdminNotificationDigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Inject(EMAIL_SERVICE) private readonly emailService: IEmailService,
  ) {}

  /**
   * Claims today's digest for every eligible user and sends the emails in the
   * background. Returns the number of digests claimed on this tick.
   */
  async processDigests(now: Date = new Date()): Promise<number> {
    const { dateStr, hours } = getLagosTimeParts(now);
    const digestHour =
      this.configService.get<number>('adminNotifications.digestHour') ?? 18;
    if (hours < digestHour) return 0;

    const recipients = await this.prisma.user.findMany({
      where: {
        isActive: true,
        emailStatus: EmailDeliveryStatus.DELIVERABLE,
        notificationDigestEnabled: true,
        adminNotifications: { some: { readAt: null } },
        adminNotificationDigests: { none: { digestDate: dateStr } },
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        churchId: true,
        church: { select: { name: true } },
      },
    });
    if (recipients.length === 0) return 0;

    const counts = await this.prisma.adminNotification.groupBy({
      by: ['userId'],
      where: { userId: { in: recipients.map((r) => r.id) }, readAt: null },
      _count: { _all: true },
    });
    const unreadByUser = new Map(counts.map((c) => [c.userId, c._count._all]));

    const claimed: ClaimedDigest[] = [];
    for (const recipient of recipients) {
      const unreadCount = unreadByUser.get(recipient.id) ?? 0;
      if (unreadCount === 0) continue;

      try {
        await this.prisma.adminNotificationDigest.create({
          data: { userId: recipient.id, digestDate: dateStr, unreadCount },
        });
      } catch (err: unknown) {
        if ((err as { code?: string })?.code === 'P2002') continue;
        this.logger.error(
          `Failed to claim admin digest for user ${recipient.id}`,
          err instanceof Error ? err.stack : String(err),
        );
        continue;
      }

      claimed.push({
        userId: recipient.id,
        churchId: recipient.churchId,
        churchName: recipient.church.name,
        email: recipient.email,
        firstName: recipient.firstName,
        unreadCount,
      });
    }

    if (claimed.length > 0) {
      setImmediate(() => {
        this.sendClaimed(claimed).catch((err) => {
          this.logger.error('Background admin digest dispatch failed', err);
        });
      });
    }

    return claimed.length;
  }

  /** Sends each claimed digest. One failure does not stop the others. */
  async sendClaimed(claimed: ClaimedDigest[]): Promise<void> {
    const loginUrl =
      this.configService.get<string>('loginUrl') ||
      'http://localhost:3000/login';

    for (const digest of claimed) {
      try {
        await this.emailService.sendAdminUnreadDigest({
          recipientEmail: digest.email,
          recipientFirstName: digest.firstName,
          unreadCount: digest.unreadCount,
          loginUrl,
          churchName: digest.churchName,
          churchId: digest.churchId,
          userId: digest.userId,
        });
      } catch (err) {
        this.logger.error(
          `Admin unread digest for user ${digest.userId} was claimed but not sent; it will not be retried today`,
          err instanceof Error ? err.stack : String(err),
        );
      }
    }
  }
}
