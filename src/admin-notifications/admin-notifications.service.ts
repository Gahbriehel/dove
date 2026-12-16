import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { CheckInReason, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdminNotificationEntityType,
  AdminNotificationType,
} from './admin-notification.constants';
import { QueryAdminNotificationsDto } from './dto/query-admin-notifications.dto';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto';

export interface NotifyInput {
  churchId: string;
  userId: string;
  actorId?: string | null;
  type: AdminNotificationType;
  title: string;
  body?: string | null;
  entityType?: AdminNotificationEntityType | null;
  entityId?: string | null;
  personId?: string | null;
}

export interface CheckInAssignmentInput {
  checkInId: string;
  churchId: string;
  personId: string;
  reason?: CheckInReason | null;
  actorId: string;
  previousAssigneeId: string | null;
  newAssigneeId: string | null | undefined;
}

const REASON_LABELS: Record<CheckInReason, string> = {
  ABSENTEEISM: 'Absenteeism',
  ILLNESS: 'Illness',
  BEREAVEMENT: 'Bereavement',
  WORKER_WELFARE: 'Worker welfare',
  DISCIPLESHIP: 'Discipleship',
  FAMILY_SUPPORT: 'Family support',
  GENERAL_CHECK_IN: 'General check-in',
};

const NOTIFICATION_SELECT = {
  id: true,
  type: true,
  title: true,
  body: true,
  entityType: true,
  entityId: true,
  personId: true,
  readAt: true,
  createdAt: true,
  actor: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.AdminNotificationSelect;

@Injectable()
export class AdminNotificationsService {
  private readonly logger = new Logger(AdminNotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Creates an in-app notification. Never throws: a notification is a side
   * effect, so a failure here is logged and must not fail the caller's request.
   */
  async notify(input: NotifyInput): Promise<void> {
    try {
      await this.prisma.adminNotification.create({
        data: {
          churchId: input.churchId,
          userId: input.userId,
          actorId: input.actorId ?? null,
          type: input.type,
          title: input.title.slice(0, 150),
          body: input.body ? input.body.slice(0, 300) : null,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          personId: input.personId ?? null,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to create ${input.type} notification for user ${input.userId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Notifies the new assignee of a pastoral check-in. Skips self-assignment,
   * unchanged assignees and cleared assignees. Never throws.
   */
  async notifyCheckInAssigned(input: CheckInAssignmentInput): Promise<void> {
    const { newAssigneeId, previousAssigneeId, actorId } = input;
    if (!newAssigneeId) return;
    if (newAssigneeId === previousAssigneeId) return;
    if (newAssigneeId === actorId) return;

    try {
      const [actor, person] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: actorId },
          select: { firstName: true, lastName: true },
        }),
        this.prisma.person.findUnique({
          where: { id: input.personId },
          select: { firstName: true, lastName: true },
        }),
      ]);

      const actorName = actor
        ? `${actor.firstName} ${actor.lastName}`.trim()
        : 'Someone';
      const personName = person
        ? `${person.firstName} ${person.lastName}`.trim()
        : 'a member';
      const reasonLabel = input.reason ? REASON_LABELS[input.reason] : null;

      await this.notify({
        churchId: input.churchId,
        userId: newAssigneeId,
        actorId,
        type: AdminNotificationType.CHECK_IN_ASSIGNED,
        title: 'New follow-up assigned',
        body: `${actorName} assigned you to follow up with ${personName}${reasonLabel ? ` (${reasonLabel})` : ''}`,
        entityType: AdminNotificationEntityType.CHECK_IN,
        entityId: input.checkInId,
        personId: input.personId,
      });
    } catch (error) {
      this.logger.error(
        `Failed to build check-in assignment notification for check-in ${input.checkInId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async findAll(userId: string, query: QueryAdminNotificationsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.AdminNotificationWhereInput = { userId };
    if (query.unreadOnly) where.readAt = null;

    const [items, total] = await Promise.all([
      this.prisma.adminNotification.findMany({
        where,
        select: NOTIFICATION_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.adminNotification.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async unreadCount(userId: string) {
    const count = await this.prisma.adminNotification.count({
      where: { userId, readAt: null },
    });
    return { count };
  }

  /**
   * Idempotent. A notification belonging to someone else is reported as not
   * found so its existence is not revealed.
   */
  async markRead(userId: string, id: string) {
    const existing = await this.prisma.adminNotification.findFirst({
      where: { id, userId },
      select: { id: true, readAt: true },
    });
    if (!existing) {
      throw new NotFoundException(`Notification with ID "${id}" not found`);
    }

    if (!existing.readAt) {
      await this.prisma.adminNotification.updateMany({
        where: { id, userId, readAt: null },
        data: { readAt: new Date() },
      });
    }

    return this.prisma.adminNotification.findFirstOrThrow({
      where: { id, userId },
      select: NOTIFICATION_SELECT,
    });
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.adminNotification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  async getPreferences(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { notificationDigestEnabled: true },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return { digestEmailEnabled: user.notificationDigestEnabled };
  }

  async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { notificationDigestEnabled: dto.digestEmailEnabled },
      select: { notificationDigestEnabled: true },
    });
    return { digestEmailEnabled: user.notificationDigestEnabled };
  }
}
