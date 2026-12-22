import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailDeliveryStatus } from '@prisma/client';
import {
  EMAIL_SERVICE,
  type AdminBirthdayDigestPerson,
  type IEmailService,
} from '../email/interfaces/email-service.interface';
import { PrismaService } from '../prisma/prisma.service';
import { getLagosTimeParts } from '../push/utils/push-time.util';

/** Roles that receive the birthday reminder. Coordinators are left out on purpose. */
export const BIRTHDAY_DIGEST_ROLES = ['ADMIN', 'SUPER_ADMIN'];

const DAY_MS = 24 * 60 * 60 * 1000;

export interface BirthdayDigestSections {
  today: AdminBirthdayDigestPerson[];
  tomorrow: AdminBirthdayDigestPerson[];
  missedYesterday: AdminBirthdayDigestPerson[];
}

interface ClaimedBirthdayDigest {
  userId: string;
  churchId: string;
  churchName: string;
  email: string;
  firstName: string;
  sections: BirthdayDigestSections;
}

interface Recipient {
  id: string;
  email: string;
  firstName: string;
  churchId: string;
  church: { name: string };
}

/**
 * Daily morning email to ADMIN and SUPER_ADMIN users listing birthdays that
 * still need a greeting: today, yesterday's missed ones, and tomorrow's as a
 * heads-up. Driven by the external `POST /push/tick` cron. From
 * ADMIN_BIRTHDAY_DIGEST_HOUR (Lagos) until midnight, each tick claims today's
 * slot per admin; the unique (userId, digestDate) key means at most one email
 * per admin per day. Days with nothing to report send nothing and claim
 * nothing, so a birthday added later that day is still picked up.
 */
@Injectable()
export class AdminBirthdayDigestService {
  private readonly logger = new Logger(AdminBirthdayDigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Inject(EMAIL_SERVICE) private readonly emailService: IEmailService,
  ) {}

  /**
   * Claims today's birthday digest for every eligible admin and sends the
   * emails in the background. Returns the number of digests claimed.
   */
  async processDigests(now: Date = new Date()): Promise<number> {
    const { year, month, day, hours, dateStr } = getLagosTimeParts(now);
    const digestHour =
      this.configService.get<number>('adminNotifications.birthdayDigestHour') ??
      7;
    if (hours < digestHour) return 0;

    const recipients: Recipient[] = await this.prisma.user.findMany({
      where: {
        isActive: true,
        emailStatus: EmailDeliveryStatus.DELIVERABLE,
        userRoles: { some: { role: { name: { in: BIRTHDAY_DIGEST_ROLES } } } },
        adminBirthdayDigests: { none: { digestDate: dateStr } },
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

    const byChurch = new Map<string, Recipient[]>();
    for (const r of recipients) {
      const list = byChurch.get(r.churchId) ?? [];
      list.push(r);
      byChurch.set(r.churchId, list);
    }

    const todayMs = Date.UTC(year, month - 1, day);
    const claimed: ClaimedBirthdayDigest[] = [];

    for (const [churchId, churchRecipients] of byChurch) {
      const sections = await this.buildSections(churchId, todayMs);
      const { today, tomorrow, missedYesterday } = sections;
      if (today.length + tomorrow.length + missedYesterday.length === 0) {
        continue;
      }

      for (const recipient of churchRecipients) {
        try {
          await this.prisma.adminBirthdayDigest.create({
            data: {
              userId: recipient.id,
              digestDate: dateStr,
              todayCount: today.length,
              tomorrowCount: tomorrow.length,
              missedCount: missedYesterday.length,
            },
          });
        } catch (err: unknown) {
          if ((err as { code?: string })?.code === 'P2002') continue;
          this.logger.error(
            `Failed to claim birthday digest for user ${recipient.id}`,
            err instanceof Error ? err.stack : String(err),
          );
          continue;
        }

        claimed.push({
          userId: recipient.id,
          churchId,
          churchName: recipient.church.name,
          email: recipient.email,
          firstName: recipient.firstName,
          sections,
        });
      }
    }

    if (claimed.length > 0) {
      setImmediate(() => {
        this.sendClaimed(claimed).catch((err) => {
          this.logger.error('Background birthday digest dispatch failed', err);
        });
      });
    }

    return claimed.length;
  }

  /**
   * Finds the church's birthdays yesterday, today and tomorrow (Lagos days,
   * given as `todayMs` = UTC midnight of today's Lagos date) that have no
   * greeting on any channel for that birthday's year.
   *
   * A 29 February birthday falls on 1 March in non-leap years, matching the
   * birthdays list.
   */
  async buildSections(
    churchId: string,
    todayMs: number,
  ): Promise<BirthdayDigestSections> {
    const targets = {
      missedYesterday: todayMs - DAY_MS,
      today: todayMs,
      tomorrow: todayMs + DAY_MS,
    };

    const people = await this.prisma.person.findMany({
      where: { churchId, dateOfBirth: { not: null } },
      select: { id: true, firstName: true, lastName: true, dateOfBirth: true },
    });

    type Match = {
      section: keyof BirthdayDigestSections;
      personId: string;
      year: number;
      person: AdminBirthdayDigestPerson;
    };
    const matches: Match[] = [];

    for (const p of people) {
      const dob = new Date(p.dateOfBirth!);
      for (const section of Object.keys(
        targets,
      ) as (keyof BirthdayDigestSections)[]) {
        const targetMs = targets[section];
        const year = new Date(targetMs).getUTCFullYear();
        const birthdayMs = Date.UTC(year, dob.getUTCMonth(), dob.getUTCDate());
        if (birthdayMs !== targetMs) continue;
        matches.push({
          section,
          personId: p.id,
          year,
          person: {
            name: `${p.firstName} ${p.lastName}`.trim(),
          },
        });
      }
    }

    const sections: BirthdayDigestSections = {
      today: [],
      tomorrow: [],
      missedYesterday: [],
    };
    if (matches.length === 0) return sections;

    const greetings = await this.prisma.birthdayGreeting.findMany({
      where: {
        churchId,
        personId: { in: [...new Set(matches.map((m) => m.personId))] },
        year: { in: [...new Set(matches.map((m) => m.year))] },
      },
      select: { personId: true, year: true },
    });
    const greeted = new Set(greetings.map((g) => `${g.personId}:${g.year}`));

    for (const m of matches) {
      if (greeted.has(`${m.personId}:${m.year}`)) continue;
      sections[m.section].push(m.person);
    }
    for (const list of Object.values(
      sections,
    ) as AdminBirthdayDigestPerson[][]) {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }
    return sections;
  }

  /** Sends each claimed digest. One failure does not stop the others. */
  async sendClaimed(claimed: ClaimedBirthdayDigest[]): Promise<void> {
    const loginUrl =
      this.configService.get<string>('loginUrl') ||
      'http://localhost:3000/login';

    for (const digest of claimed) {
      try {
        await this.emailService.sendAdminBirthdayDigest({
          recipientEmail: digest.email,
          recipientFirstName: digest.firstName,
          today: digest.sections.today,
          tomorrow: digest.sections.tomorrow,
          missedYesterday: digest.sections.missedYesterday,
          loginUrl,
          churchName: digest.churchName,
          churchId: digest.churchId,
          userId: digest.userId,
        });
      } catch (err) {
        this.logger.error(
          `Birthday digest for user ${digest.userId} was claimed but not sent; it will not be retried today`,
          err instanceof Error ? err.stack : String(err),
        );
      }
    }
  }
}
