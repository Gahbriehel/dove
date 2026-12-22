/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { AdminNotificationDigestService } from '../admin-notifications/admin-notification-digest.service';
import { AdminBirthdayDigestService } from '../birthdays/admin-birthday-digest.service';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ConfessionStatus,
  ScriptureKind,
  ScriptureStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

import { PushTickService } from './push-tick.service';
import { PushService } from './push.service';

describe('PushTickService', () => {
  let service: PushTickService;
  let digestMock: { processDigests: jest.Mock };
  let birthdayDigestMock: { processDigests: jest.Mock };
  let prismaMock: {
    notificationLog: {
      create: jest.Mock;
      update: jest.Mock;
    };
    pushSubscription: {
      findMany: jest.Mock;
    };
    nightPrayer: {
      findMany: jest.Mock;
    };
    confessionReminder: {
      findMany: jest.Mock;
    };
    scripture: {
      findMany: jest.Mock;
      update: jest.Mock;
    };
    notificationSettings: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
    };
    encouragementMessage: {
      findMany: jest.Mock;
      update: jest.Mock;
    };
  };
  let configServiceMock: {
    get: jest.Mock;
  };
  let pushServiceMock: {
    sendToSubscription: jest.Mock;
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    prismaMock = {
      notificationLog: {
        create: jest.fn(),
        update: jest.fn(),
      },
      pushSubscription: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      nightPrayer: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      confessionReminder: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      scripture: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
      notificationSettings: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      encouragementMessage: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    configServiceMock = {
      get: jest.fn((key: string) => {
        if (key === 'push.cronSecret') return 'super-secret-cron-token-123';
        return undefined;
      }),
    };

    pushServiceMock = {
      sendToSubscription: jest.fn().mockResolvedValue(true),
    };

    digestMock = { processDigests: jest.fn().mockResolvedValue(0) };
    birthdayDigestMock = { processDigests: jest.fn().mockResolvedValue(0) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PushTickService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: ConfigService, useValue: configServiceMock },
        { provide: PushService, useValue: pushServiceMock },
        { provide: AdminNotificationDigestService, useValue: digestMock },
        {
          provide: AdminBirthdayDigestService,
          useValue: birthdayDigestMock,
        },
      ],
    }).compile();

    service = module.get<PushTickService>(PushTickService);
  });

  describe('verifyCronSecret', () => {
    it('accepts correct secret in constant time', () => {
      expect(() =>
        service.verifyCronSecret('Bearer super-secret-cron-token-123'),
      ).not.toThrow();
    });

    it('rejects missing header with 401', () => {
      expect(() => service.verifyCronSecret(undefined)).toThrow(
        UnauthorizedException,
      );
    });

    it('rejects wrong secret with 401', () => {
      expect(() =>
        service.verifyCronSecret('Bearer wrong-secret-token-456'),
      ).toThrow(UnauthorizedException);
    });

    it('rejects malformed header without Bearer prefix', () => {
      expect(() =>
        service.verifyCronSecret('super-secret-cron-token-123'),
      ).toThrow(UnauthorizedException);
    });
  });

  describe('Admin unread digest step', () => {
    it('reports digestsClaimed alongside the existing fields', async () => {
      digestMock.processDigests.mockResolvedValue(4);
      const now = new Date('2026-12-16T17:30:00.000Z');

      const result = await service.processTick(now);

      expect(digestMock.processDigests).toHaveBeenCalledWith(now);
      expect(result).toEqual({
        claimed: [],
        digestsClaimed: 4,
        birthdayDigestsClaimed: 0,
        at: now.toISOString(),
      });
    });

    it('still returns push results when the digest step fails', async () => {
      digestMock.processDigests.mockRejectedValue(new Error('db down'));

      const result = await service.processTick(
        new Date('2026-12-16T17:30:00.000Z'),
      );

      expect(result.digestsClaimed).toBe(0);
      expect(result.claimed).toEqual([]);
    });
  });

  describe('Admin birthday digest step', () => {
    it('reports birthdayDigestsClaimed', async () => {
      birthdayDigestMock.processDigests.mockResolvedValue(3);
      const now = new Date('2026-12-16T06:05:00.000Z');

      const result = await service.processTick(now);

      expect(birthdayDigestMock.processDigests).toHaveBeenCalledWith(now);
      expect(result.birthdayDigestsClaimed).toBe(3);
    });

    it('still returns push and unread digest results when it fails', async () => {
      digestMock.processDigests.mockResolvedValue(2);
      birthdayDigestMock.processDigests.mockRejectedValue(new Error('db down'));

      const result = await service.processTick(
        new Date('2026-12-16T06:05:00.000Z'),
      );

      expect(result.birthdayDigestsClaimed).toBe(0);
      expect(result.digestsClaimed).toBe(2);
      expect(result.claimed).toEqual([]);
    });
  });

  describe('Claiming idempotency', () => {
    it('claims a new key and skips duplicate key if already claimed (P2002)', async () => {
      // 2026-11-08 22:00 Lagos = 21:00 UTC
      const now = new Date('2026-11-08T21:02:00.000Z');

      prismaMock.nightPrayer.findMany.mockResolvedValue([
        {
          id: 'prayer-1',
          churchId: 'church-1',
          title: 'Night Prayer',
          timeOfDay: '22:00',
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          reminderOffsetsMin: [],
          exceptions: [],
        },
      ]);

      // First tick creates notification log successfully
      prismaMock.notificationLog.create.mockResolvedValueOnce({
        id: 'log-1',
        key: 'night-prayer:2026-11-08:0',
      });

      const result1 = await service.processTick(now);
      expect(result1.claimed).toEqual(['night-prayer:2026-11-08:0']);

      // Concurrent tick fails with Prisma unique constraint P2002
      prismaMock.notificationLog.create.mockRejectedValueOnce({
        code: 'P2002',
        message: 'Unique constraint failed on the fields: (`key`)',
      });

      const result2 = await service.processTick(now);
      expect(result2.claimed).toEqual([]); // Skipped!
    });
  });

  describe('10 minute window', () => {
    it('does not send an occurrence due 11 minutes ago', async () => {
      // Prayer at 22:00 Lagos = 21:00 UTC
      // Now is 21:11:00 UTC (11 minutes past due)
      const now = new Date('2026-11-08T21:11:00.000Z');

      prismaMock.nightPrayer.findMany.mockResolvedValue([
        {
          id: 'prayer-1',
          churchId: 'church-1',
          title: 'Night Prayer',
          timeOfDay: '22:00',
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          reminderOffsetsMin: [],
          exceptions: [],
        },
      ]);

      const result = await service.processTick(now);
      expect(result.claimed).toEqual([]);
      expect(prismaMock.notificationLog.create).not.toHaveBeenCalled();
    });

    it('sends an occurrence due 5 minutes ago', async () => {
      // Prayer at 22:00 Lagos = 21:00 UTC
      // Now is 21:05:00 UTC (5 minutes past due)
      const now = new Date('2026-11-08T21:05:00.000Z');

      prismaMock.nightPrayer.findMany.mockResolvedValue([
        {
          id: 'prayer-1',
          churchId: 'church-1',
          title: 'Night Prayer',
          timeOfDay: '22:00',
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          reminderOffsetsMin: [],
          exceptions: [],
        },
      ]);
      prismaMock.notificationLog.create.mockResolvedValue({});

      const result = await service.processTick(now);
      expect(result.claimed).toEqual(['night-prayer:2026-11-08:0']);
      expect(prismaMock.notificationLog.create).toHaveBeenCalled();
    });
  });

  describe('Scripture notifications', () => {
    it('marks a scripture started 3 days ago as notified without sending', async () => {
      // Today is 2026-11-10 07:02 Lagos = 06:02 UTC
      const now = new Date('2026-11-10T06:02:00.000Z');

      prismaMock.scripture.findMany.mockResolvedValue([
        {
          id: 'sc-old',
          churchId: 'church-1',
          kind: ScriptureKind.WEEK,
          text: 'Be strong and courageous',
          reference: 'Joshua 1:9',
          startsOn: new Date('2026-11-07T00:00:00.000Z'), // 3 days ago
          status: ScriptureStatus.PUBLISHED,
          notifyMembers: true,
          notifiedAt: null,
        },
      ]);

      const result = await service.processTick(now);
      // Not claimed / not sent
      expect(result.claimed).not.toContain('scripture:sc-old');
      // Silently marked notified
      expect(prismaMock.scripture.update).toHaveBeenCalledWith({
        where: { id: 'sc-old' },
        data: { notifiedAt: now },
      });
    });

    it('sends a scripture published after its send time on the next tick', async () => {
      // 2026-11-10 15:00 Lagos = 14:00 UTC, long after the 07:00 send time
      const now = new Date('2026-11-10T14:00:00.000Z');
      prismaMock.notificationLog.create.mockResolvedValue({});
      prismaMock.scripture.findMany.mockResolvedValue([
        {
          id: 'sc-late',
          churchId: 'church-1',
          kind: ScriptureKind.WEEK,
          text: 'Be strong and courageous',
          reference: 'Joshua 1:9',
          startsOn: new Date('2026-11-10T00:00:00.000Z'),
          status: ScriptureStatus.PUBLISHED,
          notifyMembers: true,
          notifiedAt: null,
        },
      ]);

      const result = await service.processTick(now);
      expect(result.claimed).toContain('scripture:sc-late');
    });

    it('waits for the send time when published before it', async () => {
      // 2026-11-10 06:00 Lagos = 05:00 UTC, before the 07:00 send time
      const now = new Date('2026-11-10T05:00:00.000Z');
      prismaMock.scripture.findMany.mockResolvedValue([
        {
          id: 'sc-early',
          churchId: 'church-1',
          kind: ScriptureKind.WEEK,
          text: 'Be strong and courageous',
          reference: 'Joshua 1:9',
          startsOn: new Date('2026-11-10T00:00:00.000Z'),
          status: ScriptureStatus.PUBLISHED,
          notifyMembers: true,
          notifiedAt: null,
        },
      ]);

      const result = await service.processTick(now);
      expect(result.claimed).not.toContain('scripture:sc-early');
    });

    it('does not send when notifyMembers is false (filtered by query)', async () => {
      // The query includes notifyMembers: true, so Prisma returns empty
      prismaMock.scripture.findMany.mockResolvedValue([]);

      const now = new Date('2026-11-08T06:01:00.000Z');
      const result = await service.processTick(now);
      expect(result.claimed).toEqual([]);
      expect(prismaMock.scripture.update).not.toHaveBeenCalled();
    });
  });

  describe('announce (one-off sends)', () => {
    it('claims the key, then dispatches to topic subscribers', async () => {
      prismaMock.notificationLog.create.mockResolvedValue({});
      prismaMock.pushSubscription.findMany.mockResolvedValue([
        { endpoint: 'e1', topics: ['encouragement'] },
        { endpoint: 'e2', topics: ['night-prayer'] },
      ]);
      const sent = await service.announce({
        churchId: 'church-1',
        key: 'social-link:1',
        topic: 'encouragement',
        title: 'T',
        body: 'B',
        url: '/#socials',
        tag: 'social-link',
      });
      expect(sent).toBe(true);
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      expect(pushServiceMock.sendToSubscription).toHaveBeenCalledTimes(1);
    });

    it('does not send twice for an already-claimed key', async () => {
      prismaMock.notificationLog.create.mockRejectedValue({ code: 'P2002' });
      const sent = await service.announce({
        churchId: 'church-1',
        key: 'social-link:1',
        topic: 'encouragement',
        title: 'T',
        body: 'B',
        url: '/#socials',
        tag: 'social-link',
      });
      expect(sent).toBe(false);
      expect(pushServiceMock.sendToSubscription).not.toHaveBeenCalled();
    });

    it('sends always-on topics (events) to every subscriber, whatever their topics', async () => {
      prismaMock.notificationLog.create.mockResolvedValue({});
      prismaMock.pushSubscription.findMany.mockResolvedValue([
        { endpoint: 'e1', topics: ['encouragement'] },
        { endpoint: 'e2', topics: ['night-prayer'] },
        { endpoint: 'e3', topics: [] },
      ]);
      const sent = await service.announce({
        churchId: 'church-1',
        key: 'event:1',
        topic: 'events',
        title: 'New event: Vigil',
        body: 'B',
        url: '/events/1',
        tag: 'event-1',
      });
      expect(sent).toBe(true);
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      expect(pushServiceMock.sendToSubscription).toHaveBeenCalledTimes(3);
      expect(prismaMock.notificationLog.update).toHaveBeenCalledWith({
        where: { key: 'event:1' },
        data: { recipients: 3, delivered: 3, failed: 0 },
      });
    });
  });

  describe('Encouragement rotation order', () => {
    it('picks never-sent message first, then oldest lastSentAt', async () => {
      // Lagos 2026-11-08 is Sunday (day 0)
      // Slot at 12:30 Lagos = 11:30 UTC
      const now = new Date('2026-11-08T11:31:00.000Z');

      prismaMock.notificationSettings.findMany.mockResolvedValue([
        {
          churchId: 'church-1',
          encouragementSlots: [{ day: 0, time: '12:30' }],
        },
      ]);

      prismaMock.encouragementMessage.findMany.mockResolvedValue([
        {
          id: 'msg-never-sent',
          churchId: 'church-1',
          text: 'Peace be with you',
          reference: 'John 14:27',
          isActive: true,
          lastSentAt: null,
        },
      ]);
      prismaMock.notificationLog.create.mockResolvedValue({});

      const result = await service.processTick(now);
      expect(result.claimed).toEqual(['encouragement:2026-11-08:12:30']);

      expect(prismaMock.encouragementMessage.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { churchId: 'church-1', isActive: true },
          orderBy: [
            { lastSentAt: { sort: 'asc', nulls: 'first' } },
            { createdAt: 'asc' },
          ],
        }),
      );
    });

    it('fires a random-window slot once, at a stable time inside the window', async () => {
      const settings = [
        {
          churchId: 'church-1',
          encouragementSlots: [{ day: 0, from: '09:00', to: '19:00' }],
        },
      ];
      prismaMock.notificationSettings.findMany.mockResolvedValue(settings);
      prismaMock.encouragementMessage.findMany.mockResolvedValue([
        { id: 'm1', text: 'One', reference: null, lastSentAt: null },
        { id: 'm2', text: 'Two', reference: null, lastSentAt: null },
      ]);
      prismaMock.notificationLog.create.mockResolvedValue({});

      // Sweep the Lagos day in 5-minute ticks: exactly one tick should claim it.
      let claimedTicks = 0;
      for (let m = 0; m < 24 * 60; m += 5) {
        const now = new Date(Date.UTC(2026, 10, 8, 0, 0) + m * 60_000);
        const result = await service.processTick(now);
        if (result.claimed.includes('encouragement:2026-11-08:09:00-19:00')) {
          claimedTicks++;
          const lagosHour = (now.getUTCHours() + 1) % 24;
          expect(lagosHour).toBeGreaterThanOrEqual(9);
          expect(lagosHour).toBeLessThanOrEqual(19);
        }
      }
      // create() mock never rejects here, so every due tick claims; the 10 min
      // due-window spans two 5-minute ticks, so the unique key is what dedupes in prod.
      expect(claimedTicks).toBeGreaterThanOrEqual(1);
      expect(claimedTicks).toBeLessThanOrEqual(2);
    });

    it('skips slot and does not log when no active encouragement messages exist', async () => {
      const now = new Date('2026-11-08T11:31:00.000Z');

      prismaMock.notificationSettings.findMany.mockResolvedValue([
        {
          churchId: 'church-1',
          encouragementSlots: [{ day: 0, time: '12:30' }],
        },
      ]);

      // No active messages
      prismaMock.encouragementMessage.findMany.mockResolvedValue([]);

      const result = await service.processTick(now);
      expect(result.claimed).toEqual([]);
      expect(prismaMock.notificationLog.create).not.toHaveBeenCalled();
    });
  });

  describe('Confession reminders day and date filtering', () => {
    it('sends confession reminder when matching day and within date range', async () => {
      // 2026-11-08 (Sunday, day 0) at 06:31 Lagos = 05:31 UTC
      const now = new Date('2026-11-08T05:31:00.000Z');

      prismaMock.confessionReminder.findMany.mockResolvedValue([
        {
          id: 'rem-1',
          confessionId: 'conf-1',
          timeOfDay: '06:30',
          daysOfWeek: [0, 1, 2], // Sunday included
          startsOn: new Date('2026-11-01T00:00:00.000Z'),
          endsOn: new Date('2026-11-30T00:00:00.000Z'),
          message: 'Declare your blessings',
          confession: {
            id: 'conf-1',
            churchId: 'church-1',
            title: 'Daily Confession',
            slug: 'daily-confession',
            body: 'I am blessed and highly favoured',
            scriptureRef: 'Deut 28',
            status: ConfessionStatus.PUBLISHED,
          },
        },
      ]);
      prismaMock.notificationLog.create.mockResolvedValue({});

      const result = await service.processTick(now);
      expect(result.claimed).toEqual(['confession:rem-1:2026-11-08']);
      expect(prismaMock.notificationLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          key: 'confession:rem-1:2026-11-08',
          title: 'Daily Confession',
          body: 'Declare your blessings',
          url: '/confessions/daily-confession',
        }),
      });
    });

    it('skips confession reminder when day of week does not match', async () => {
      // 2026-11-08 is Sunday (0)
      const now = new Date('2026-11-08T05:31:00.000Z');

      prismaMock.confessionReminder.findMany.mockResolvedValue([
        {
          id: 'rem-weekdays',
          confessionId: 'conf-1',
          timeOfDay: '06:30',
          daysOfWeek: [1, 2, 3, 4, 5], // Monday - Friday only
          startsOn: null,
          endsOn: null,
          message: null,
          confession: {
            id: 'conf-1',
            churchId: 'church-1',
            title: 'Workday Confession',
            slug: 'workday-confession',
            body: 'Grace at work',
            scriptureRef: null,
            status: ConfessionStatus.PUBLISHED,
          },
        },
      ]);

      const result = await service.processTick(now);
      expect(result.claimed).toEqual([]);
    });
  });
});
