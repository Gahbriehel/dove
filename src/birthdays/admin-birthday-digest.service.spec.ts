import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { EMAIL_SERVICE } from '../email/interfaces/email-service.interface';
import { PrismaService } from '../prisma/prisma.service';
import { AdminBirthdayDigestService } from './admin-birthday-digest.service';

/** 07:05 Lagos (UTC+1) on 2026-12-22. */
const MORNING = new Date('2026-12-22T06:05:00.000Z');
/** 06:59 Lagos on 2026-12-22. */
const BEFORE_HOUR = new Date('2026-12-22T05:59:00.000Z');
/** 23:30 UTC on 2026-12-21 is 00:30 Lagos on 2026-12-22: still before 7am. */
const LAGOS_JUST_AFTER_MIDNIGHT = new Date('2026-12-21T23:30:00.000Z');

const recipient = (id: string, churchId = 'church-1') => ({
  id,
  email: `${id}@church.org`,
  firstName: `First-${id}`,
  churchId,
  church: { name: 'Grace Church' },
});

const person = (id: string, dob: string, firstName = id, lastName = 'X') => ({
  id,
  firstName,
  lastName,
  dateOfBirth: new Date(`${dob}T00:00:00.000Z`),
});

describe('AdminBirthdayDigestService', () => {
  let service: AdminBirthdayDigestService;
  let claimedKeys: Set<string>;
  let prismaMock: {
    user: { findMany: jest.Mock };
    person: { findMany: jest.Mock };
    birthdayGreeting: { findMany: jest.Mock };
    adminBirthdayDigest: { create: jest.Mock };
  };
  let emailMock: { sendAdminBirthdayDigest: jest.Mock };

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick'] });
    claimedKeys = new Set();

    prismaMock = {
      user: { findMany: jest.fn().mockResolvedValue([]) },
      person: { findMany: jest.fn().mockResolvedValue([]) },
      birthdayGreeting: { findMany: jest.fn().mockResolvedValue([]) },
      adminBirthdayDigest: {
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
      sendAdminBirthdayDigest: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminBirthdayDigestService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: EMAIL_SERVICE, useValue: emailMock },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'adminNotifications.birthdayDigestHour') return 7;
              if (key === 'loginUrl') return 'https://admin.example.org/login';
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    service = module.get(AdminBirthdayDigestService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** Runs the background send queued with setImmediate. */
  const flushSends = async () => {
    jest.runAllTimers();
    await new Promise((r) => process.nextTick(r));
    await new Promise((r) => process.nextTick(r));
  };

  it('does nothing before the send hour in Lagos', async () => {
    expect(await service.processDigests(BEFORE_HOUR)).toBe(0);
    expect(await service.processDigests(LAGOS_JUST_AFTER_MIDNIGHT)).toBe(0);
    expect(prismaMock.user.findMany).not.toHaveBeenCalled();
  });

  it('targets only active, deliverable ADMIN and SUPER_ADMIN users not yet sent today', async () => {
    await service.processDigests(MORNING);

    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          emailStatus: 'DELIVERABLE',
          userRoles: {
            some: { role: { name: { in: ['ADMIN', 'SUPER_ADMIN'] } } },
          },
          adminBirthdayDigests: { none: { digestDate: '2026-12-22' } },
        },
      }),
    );
  });

  it('sends today, missed yesterday and tomorrow, leaving out anyone already greeted', async () => {
    prismaMock.user.findMany.mockResolvedValue([recipient('u1')]);
    prismaMock.person.findMany.mockResolvedValue([
      person('today', '1996-12-22', 'Tolu', 'Ade'),
      person('greetedToday', '1990-12-22'),
      person('yesterday', '1985-12-21', 'Mary', 'Poe'),
      person('tomorrow', '2000-12-23', 'John', 'Roe'),
      person('nextWeek', '2000-12-29'),
    ]);
    prismaMock.birthdayGreeting.findMany.mockResolvedValue([
      // A WhatsApp greeting counts too: the query has no channel filter.
      { personId: 'greetedToday', year: 2026 },
    ]);

    expect(await service.processDigests(MORNING)).toBe(1);
    expect(prismaMock.birthdayGreeting.findMany).toHaveBeenCalledWith({
      where: {
        churchId: 'church-1',
        personId: {
          in: expect.arrayContaining([
            'today',
            'greetedToday',
            'yesterday',
            'tomorrow',
          ]) as unknown,
        },
        year: { in: [2026] },
      },
      select: { personId: true, year: true },
    });
    expect(prismaMock.adminBirthdayDigest.create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        digestDate: '2026-12-22',
        todayCount: 1,
        tomorrowCount: 1,
        missedCount: 1,
      },
    });

    await flushSends();
    expect(emailMock.sendAdminBirthdayDigest).toHaveBeenCalledWith({
      recipientEmail: 'u1@church.org',
      recipientFirstName: 'First-u1',
      today: [{ name: 'Tolu Ade' }],
      tomorrow: [{ name: 'John Roe' }],
      missedYesterday: [{ name: 'Mary Poe' }],
      loginUrl: 'https://admin.example.org/login',
      churchName: 'Grace Church',
      churchId: 'church-1',
      userId: 'u1',
    });
  });

  it('sends nothing and claims nothing on a day with no birthdays to report', async () => {
    prismaMock.user.findMany.mockResolvedValue([recipient('u1')]);
    prismaMock.person.findMany.mockResolvedValue([
      person('later', '1990-06-01'),
    ]);

    expect(await service.processDigests(MORNING)).toBe(0);
    await flushSends();
    expect(prismaMock.adminBirthdayDigest.create).not.toHaveBeenCalled();
    expect(emailMock.sendAdminBirthdayDigest).not.toHaveBeenCalled();
  });

  it('sends at most one email per admin per day across ticks', async () => {
    prismaMock.user.findMany.mockResolvedValue([recipient('u1')]);
    prismaMock.person.findMany.mockResolvedValue([
      person('today', '1996-12-22'),
    ]);

    expect(await service.processDigests(MORNING)).toBe(1);
    expect(
      await service.processDigests(new Date('2026-12-22T06:15:00.000Z')),
    ).toBe(0);
    await flushSends();
    expect(emailMock.sendAdminBirthdayDigest).toHaveBeenCalledTimes(1);
  });

  it('builds each church its own list', async () => {
    prismaMock.user.findMany.mockResolvedValue([
      recipient('u1', 'church-1'),
      recipient('u2', 'church-1'),
      recipient('u3', 'church-2'),
    ]);
    prismaMock.person.findMany.mockImplementation(
      ({ where }: { where: { churchId: string } }) =>
        Promise.resolve(
          where.churchId === 'church-1'
            ? [person('a', '1990-12-22')]
            : [person('b', '1990-12-23')],
        ),
    );

    expect(await service.processDigests(MORNING)).toBe(3);
    expect(prismaMock.person.findMany).toHaveBeenCalledTimes(2);
    await flushSends();

    const calls = emailMock.sendAdminBirthdayDigest.mock.calls.map(
      ([d]: [{ userId: string; today: unknown[]; tomorrow: unknown[] }]) => [
        d.userId,
        d.today.length,
        d.tomorrow.length,
      ],
    );
    expect(calls).toEqual([
      ['u1', 1, 0],
      ['u2', 1, 0],
      ['u3', 0, 1],
    ]);
  });

  it('checks greetings against the right year across new year', async () => {
    // 07:05 Lagos on 2027-01-01.
    const newYear = new Date('2027-01-01T06:05:00.000Z');
    prismaMock.user.findMany.mockResolvedValue([recipient('u1')]);
    prismaMock.person.findMany.mockResolvedValue([
      person('dec31', '1990-12-31'),
      person('jan2', '1990-01-02'),
    ]);

    expect(await service.processDigests(newYear)).toBe(1);
    const [query] = prismaMock.birthdayGreeting.findMany.mock.calls[0] as [
      { where: { year: { in: number[] } } },
    ];
    expect(query.where.year.in.sort()).toEqual([2026, 2027]);

    await flushSends();
    const [data] = emailMock.sendAdminBirthdayDigest.mock.calls[0] as [
      { missedYesterday: unknown[]; tomorrow: unknown[] },
    ];
    expect(data.missedYesterday).toEqual([{ name: 'dec31 X' }]);
    expect(data.tomorrow).toEqual([{ name: 'jan2 X' }]);
  });

  it('treats a 29 February birthday as 1 March in a non-leap year', async () => {
    const sections = await service.buildSections(
      'church-1',
      Date.UTC(2027, 2, 1),
    );
    expect(sections.today).toEqual([]);

    prismaMock.person.findMany.mockResolvedValue([
      person('leap', '2000-02-29'),
    ]);
    const march1 = await service.buildSections(
      'church-1',
      Date.UTC(2027, 2, 1),
    );
    expect(march1.today).toEqual([{ name: 'leap X' }]);
    expect(march1.missedYesterday).toEqual([]);
  });

  it('keeps sending to other admins when one email fails', async () => {
    prismaMock.user.findMany.mockResolvedValue([
      recipient('u1'),
      recipient('u2'),
    ]);
    prismaMock.person.findMany.mockResolvedValue([
      person('today', '1996-12-22'),
    ]);
    emailMock.sendAdminBirthdayDigest
      .mockRejectedValueOnce(new Error('resend down'))
      .mockResolvedValueOnce(undefined);

    expect(await service.processDigests(MORNING)).toBe(2);
    await flushSends();
    expect(emailMock.sendAdminBirthdayDigest).toHaveBeenCalledTimes(2);
  });
});
