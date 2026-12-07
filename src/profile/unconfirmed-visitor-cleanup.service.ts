import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MembershipStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** An unconfirmed visitor is deleted once it is this old. */
export const UNCONFIRMED_VISITOR_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * POST /profile/claim creates a placeholder "New Visitor" for any unknown
 * email. When the email was mistyped the link never reaches the person, so
 * the record is never confirmed and lingers for admins to see.
 *
 * A record is only removed when it is provably untouched: never confirmed,
 * no live magic link, no PIN or login account, and nothing hanging off it
 * (most relations cascade, so they must be checked explicitly).
 */
@Injectable()
export class UnconfirmedVisitorCleanupService {
  private readonly logger = new Logger(UnconfirmedVisitorCleanupService.name);

  constructor(private readonly prisma: PrismaService) {}

  buildWhere(now: Date): Prisma.PersonWhereInput {
    const cutoff = new Date(now.getTime() - UNCONFIRMED_VISITOR_TTL_MS);
    return {
      namesConfirmed: false,
      membershipStatus: MembershipStatus.VISITOR,
      createdAt: { lt: cutoff },
      userId: null,
      pinHash: null,
      // Skip anyone who re-requested a link recently (still within its TTL).
      OR: [
        { profileTokenExpiresAt: null },
        { profileTokenExpiresAt: { lt: now } },
      ],
      registrations: { none: {} },
      departmentMemberships: { none: {} },
      pastoralCheckIns: { none: {} },
      outreachMessages: { none: {} },
      birthdayGreetings: { none: {} },
      pushSubscriptions: { none: {} },
      relationshipsFrom: { none: {} },
      relationshipsTo: { none: {} },
      createdRelationships: { none: {} },
    };
  }

  @Cron(CronExpression.EVERY_HOUR)
  async handleCron(): Promise<void> {
    try {
      await this.cleanup();
    } catch (error) {
      this.logger.error(
        `Unconfirmed visitor cleanup failed: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  async cleanup(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.person.deleteMany({
      where: this.buildWhere(now),
    });
    if (count > 0) {
      this.logger.log(`Deleted ${count} unconfirmed visitor record(s)`);
    }
    return count;
  }
}
