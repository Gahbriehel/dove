import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { callArg } from '../common/testing/mock.util';
import { EMAIL_SERVICE } from '../email/interfaces/email-service.interface';
import { PrismaService } from '../prisma/prisma.service';
import { AdminNotificationDigestService } from './admin-notification-digest.service';

/** 18:30 Lagos (UTC+1) on 2026-12-16. */
const EVENING = new Date('2026-12-16T17:30:00.000Z');
/** 17:59 Lagos on 2026-12-16. */
const BEFORE_HOUR = new Date('2026-12-16T16:59:00.000Z');
/** 18:05 Lagos on 2026-12-17. */
const NEXT_EVENING = new Date('2026-12-17T17:05:00.000Z');

const recipient = (id: string) => ({
  id,
  email: `${id}@church.org`,
  firstName: `First-${id}`,
  churchId: 'church-1',
  church: { name: 'Grace Church' },
});

describe('AdminNotificationDigestService', () => {
  let service: AdminNotificationDigestService;
  let claimedKeys: Set<string>;
  let prismaMock: {
    user: { findMany: jest.Mock };
    adminNotification: { groupBy: jest.Mock };
    adminNotificationDigest: { create: jest.Mock };
  };
  let emailMock: { sendAdminUnreadDigest: jest.Mock };
  let digestHour: number;

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    digestHour = 18;
    claimedKeys = new Set();

    prismaMock = {
      user: { findMany: jest.fn().mockResolvedValue([]) },
      adminNotification: { groupBy: jest.fn().mockResolvedValue([]) },
      adminNotificationDigest: {
        // Behaves like the (userId, digestDate) unique key.
        create: jest.fn(
          ({ data }: { data: { userId: string; digestDate: string } }) => {
            const key = `${data.userId}:${data.digestDate}`;
            if (claimedKeys.has(key)) {
              return Promise.reject(
                Object.assign(new Error('Unique constraint failed'), {
                  code: 'P2002',
                }),
              );
            }
            claimedKeys.add(key);
            return Promise.resolve(data);
          },
        ),
      },
    };
    emailMock = {
      sendAdminUnreadDigest: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminNotificationDigestService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: EMAIL_SERVICE, useValue: emailMock },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'adminNotifications.digestHour') return digestHour;
              if (key === 'loginUrl') return 'https://admin.example.org/login';
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    service = module.get(AdminNotificationDigestService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** Runs the background send scheduled with setImmediate. */
  const flushBackground = async () => {
    jest.runAllTimers();
    await new Promise((resolve) => process.nextTick(resolve));
    await Promise.resolve();
  };

  const givenUnread = (counts: Record<string, number>) => {
    prismaMock.user.findMany.mockImplementation(
      ({
        where,
      }: {
        where: { adminNotificationDigests: { none: { digestDate: string } } };
      }) => {
        const today = where.adminNotificationDigests.none.digestDate;
        return Promise.resolve(
          Object.keys(counts)
            .filter((id) => !claimedKeys.has(`${id}:${today}`))
            .map(recipient),
        );
      },
    );
    prismaMock.adminNotification.groupBy.mockResolvedValue(
      Object.entries(counts).map(([userId, n]) => ({
        userId,
        _count: { _all: n },
      })),
    );
  };

  it('sends nothing before ADMIN_DIGEST_HOUR', async () => {
    givenUnread({ u1: 2 });

    await expect(service.processDigests(BEFORE_HOUR)).resolves.toBe(0);
    await flushBackground();

    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
    expect(emailMock.sendAdminUnreadDigest).not.toHaveBeenCalled();
  });

  it('respects a custom ADMIN_DIGEST_HOUR', async () => {
    digestHour = 0;
    givenUnread({ u1: 2 });

    await expect(service.processDigests(BEFORE_HOUR)).resolves.toBe(1);
  });

  it('only selects active, deliverable, opted-in users with unread items and no digest today', async () => {
    await service.processDigests(EVENING);

    const { where } = callArg(prismaMock.user.findMany);
    expect(where).toEqual({
      isActive: true,
      emailStatus: 'DELIVERABLE',
      notificationDigestEnabled: true,
      adminNotifications: { some: { readAt: null } },
      adminNotificationDigests: { none: { digestDate: '2026-12-16' } },
    });
  });

  it('emails the total unread count with the login link', async () => {
    givenUnread({ u1: 7 });

    await expect(service.processDigests(EVENING)).resolves.toBe(1);
    await flushBackground();

    expect(emailMock.sendAdminUnreadDigest).toHaveBeenCalledWith({
      recipientEmail: 'u1@church.org',
      recipientFirstName: 'First-u1',
      unreadCount: 7,
      loginUrl: 'https://admin.example.org/login',
      churchName: 'Grace Church',
      churchId: 'church-1',
      userId: 'u1',
    });
    expect(prismaMock.adminNotificationDigest.create).toHaveBeenCalledWith({
      data: { userId: 'u1', digestDate: '2026-12-16', unreadCount: 7 },
    });
  });

  it('sends exactly one email per user per Lagos day across repeated ticks', async () => {
    givenUnread({ u1: 2, u2: 1 });

    await service.processDigests(EVENING);
    await service.processDigests(new Date(EVENING.getTime() + 5 * 60_000));
    await service.processDigests(new Date(EVENING.getTime() + 10 * 60_000));
    await flushBackground();

    expect(emailMock.sendAdminUnreadDigest).toHaveBeenCalledTimes(2);
  });

  it('skips a user whose slot was claimed by a concurrent tick (P2002)', async () => {
    givenUnread({ u1: 2 });
    claimedKeys.add('u1:2026-12-16');
    // Simulate a stale read: the user query still returns u1.
    prismaMock.user.findMany.mockResolvedValue([recipient('u1')]);

    await expect(service.processDigests(EVENING)).resolves.toBe(0);
    await flushBackground();

    expect(emailMock.sendAdminUnreadDigest).not.toHaveBeenCalled();
  });

  it('emails the user again the next day if items are still unread', async () => {
    givenUnread({ u1: 2 });

    await service.processDigests(EVENING);
    await service.processDigests(NEXT_EVENING);
    await flushBackground();

    expect(emailMock.sendAdminUnreadDigest).toHaveBeenCalledTimes(2);
    expect(claimedKeys).toEqual(new Set(['u1:2026-12-16', 'u1:2026-12-17']));
  });

  it('skips users with 0 unread', async () => {
    prismaMock.user.findMany.mockResolvedValue([recipient('u1')]);
    prismaMock.adminNotification.groupBy.mockResolvedValue([]);

    await expect(service.processDigests(EVENING)).resolves.toBe(0);
    expect(prismaMock.adminNotificationDigest.create).not.toHaveBeenCalled();
  });

  it("keeps sending to others when one user's email fails", async () => {
    emailMock.sendAdminUnreadDigest
      .mockRejectedValueOnce(new Error('Resend down'))
      .mockResolvedValueOnce(undefined);

    await service.sendClaimed([
      {
        userId: 'u1',
        churchId: 'church-1',
        churchName: 'Grace Church',
        email: 'u1@church.org',
        firstName: 'A',
        unreadCount: 1,
      },
      {
        userId: 'u2',
        churchId: 'church-1',
        churchName: 'Grace Church',
        email: 'u2@church.org',
        firstName: 'B',
        unreadCount: 1,
      },
    ]);

    expect(emailMock.sendAdminUnreadDigest).toHaveBeenCalledTimes(2);
  });
});
