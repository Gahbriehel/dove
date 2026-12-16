import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CheckInReason } from '@prisma/client';
import { callArg } from '../common/testing/mock.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdminNotificationsService,
  CheckInAssignmentInput,
} from './admin-notifications.service';

describe('AdminNotificationsService', () => {
  let service: AdminNotificationsService;
  let prismaMock: {
    adminNotification: {
      create: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      findFirstOrThrow: jest.Mock;
      count: jest.Mock;
      updateMany: jest.Mock;
    };
    user: { findUnique: jest.Mock; update: jest.Mock };
    person: { findUnique: jest.Mock };
  };

  beforeEach(async () => {
    prismaMock = {
      adminNotification: {
        create: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        findFirstOrThrow: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ firstName: 'Ada', lastName: 'Obi' }),
        update: jest.fn(),
      },
      person: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ firstName: 'John', lastName: 'Doe' }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminNotificationsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get(AdminNotificationsService);
  });

  describe('notifyCheckInAssigned', () => {
    const base: CheckInAssignmentInput = {
      checkInId: 'checkin-1',
      churchId: 'church-1',
      personId: 'person-1',
      reason: CheckInReason.ILLNESS,
      actorId: 'user-actor',
      previousAssigneeId: null,
      newAssigneeId: 'user-assignee',
    };

    it('notifies the assignee when a check-in is created with one', async () => {
      await service.notifyCheckInAssigned(base);

      expect(prismaMock.adminNotification.create).toHaveBeenCalledTimes(1);
      const { data } = callArg(prismaMock.adminNotification.create);
      expect(data).toEqual({
        churchId: 'church-1',
        userId: 'user-assignee',
        actorId: 'user-actor',
        type: 'CHECK_IN_ASSIGNED',
        title: 'New follow-up assigned',
        body: 'Ada Obi assigned you to follow up with John Doe (Illness)',
        entityType: 'CHECK_IN',
        entityId: 'checkin-1',
        personId: 'person-1',
      });
    });

    it('notifies the new assignee on reassignment', async () => {
      await service.notifyCheckInAssigned({
        ...base,
        previousAssigneeId: 'user-old',
      });

      const { data } = callArg(prismaMock.adminNotification.create);
      expect(data.userId).toBe('user-assignee');
    });

    it('does not notify on self-assignment', async () => {
      await service.notifyCheckInAssigned({
        ...base,
        newAssigneeId: 'user-actor',
      });
      expect(prismaMock.adminNotification.create).not.toHaveBeenCalled();
    });

    it('does not notify when the assignee is unchanged', async () => {
      await service.notifyCheckInAssigned({
        ...base,
        previousAssigneeId: 'user-assignee',
      });
      expect(prismaMock.adminNotification.create).not.toHaveBeenCalled();
    });

    it('does not notify when the assignee is cleared', async () => {
      await service.notifyCheckInAssigned({
        ...base,
        previousAssigneeId: 'user-old',
        newAssigneeId: null,
      });
      expect(prismaMock.adminNotification.create).not.toHaveBeenCalled();
    });

    it('never throws when creating the notification fails', async () => {
      prismaMock.adminNotification.create.mockRejectedValue(
        new Error('db down'),
      );
      await expect(
        service.notifyCheckInAssigned(base),
      ).resolves.toBeUndefined();
    });

    it('never throws when looking up names fails', async () => {
      prismaMock.user.findUnique.mockRejectedValue(new Error('db down'));
      await expect(
        service.notifyCheckInAssigned(base),
      ).resolves.toBeUndefined();
    });
  });

  describe('findAll', () => {
    it('only queries the caller, newest first, with pagination meta', async () => {
      prismaMock.adminNotification.count.mockResolvedValue(42);

      const result = await service.findAll('user-1', {
        page: 2,
        limit: 20,
        unreadOnly: true,
      });

      const args = callArg<{
        where: Record<string, unknown>;
        orderBy: unknown;
        skip: number;
        take: number;
      }>(prismaMock.adminNotification.findMany);
      expect(args.where).toEqual({ userId: 'user-1', readAt: null });
      expect(args.orderBy).toEqual({ createdAt: 'desc' });
      expect(args.skip).toBe(20);
      expect(args.take).toBe(20);
      expect(result.meta).toEqual({
        total: 42,
        page: 2,
        limit: 20,
        totalPages: 3,
      });
    });

    it('includes read items when unreadOnly is false', async () => {
      await service.findAll('user-1', { unreadOnly: false });
      const { where } = callArg(prismaMock.adminNotification.findMany);
      expect(where).toEqual({ userId: 'user-1' });
    });
  });

  describe('unreadCount', () => {
    it("counts only the caller's unread notifications", async () => {
      prismaMock.adminNotification.count.mockResolvedValue(3);

      await expect(service.unreadCount('user-1')).resolves.toEqual({
        count: 3,
      });
      const { where } = callArg(prismaMock.adminNotification.count);
      expect(where).toEqual({ userId: 'user-1', readAt: null });
    });
  });

  describe('markRead', () => {
    it("returns 404 for another user's notification", async () => {
      prismaMock.adminNotification.findFirst.mockResolvedValue(null);

      await expect(service.markRead('user-1', 'n-other')).rejects.toThrow(
        NotFoundException,
      );
      const { where } = callArg(prismaMock.adminNotification.findFirst);
      expect(where).toEqual({ id: 'n-other', userId: 'user-1' });
      expect(prismaMock.adminNotification.updateMany).not.toHaveBeenCalled();
    });

    it('sets readAt on an unread notification', async () => {
      prismaMock.adminNotification.findFirst.mockResolvedValue({
        id: 'n-1',
        readAt: null,
      });
      prismaMock.adminNotification.findFirstOrThrow.mockResolvedValue({
        id: 'n-1',
      });

      await service.markRead('user-1', 'n-1');

      const { where } = callArg(prismaMock.adminNotification.updateMany);
      expect(where).toEqual({ id: 'n-1', userId: 'user-1', readAt: null });
    });

    it('keeps the original readAt when already read', async () => {
      const readAt = new Date('2026-12-01T10:00:00Z');
      prismaMock.adminNotification.findFirst.mockResolvedValue({
        id: 'n-1',
        readAt,
      });
      prismaMock.adminNotification.findFirstOrThrow.mockResolvedValue({
        id: 'n-1',
        readAt,
      });

      const result = await service.markRead('user-1', 'n-1');

      expect(prismaMock.adminNotification.updateMany).not.toHaveBeenCalled();
      expect(result.readAt).toBe(readAt);
    });
  });

  describe('markAllRead', () => {
    it("only touches the caller's unread rows", async () => {
      prismaMock.adminNotification.updateMany.mockResolvedValue({ count: 3 });

      await expect(service.markAllRead('user-1')).resolves.toEqual({
        updated: 3,
      });
      const { where } = callArg(prismaMock.adminNotification.updateMany);
      expect(where).toEqual({ userId: 'user-1', readAt: null });
    });
  });

  describe('preferences', () => {
    it('reads the digest opt-in flag', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        notificationDigestEnabled: true,
      });
      await expect(service.getPreferences('user-1')).resolves.toEqual({
        digestEmailEnabled: true,
      });
    });

    it("updates only the caller's flag", async () => {
      prismaMock.user.update.mockResolvedValue({
        notificationDigestEnabled: false,
      });

      await expect(
        service.updatePreferences('user-1', { digestEmailEnabled: false }),
      ).resolves.toEqual({ digestEmailEnabled: false });
      const args = callArg(prismaMock.user.update);
      expect(args.where).toEqual({ id: 'user-1' });
      expect(args.data).toEqual({ notificationDigestEnabled: false });
    });
  });
});
