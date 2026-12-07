import { MembershipStatus, Prisma } from '@prisma/client';
import {
  UNCONFIRMED_VISITOR_TTL_MS,
  UnconfirmedVisitorCleanupService,
} from './unconfirmed-visitor-cleanup.service';

describe('UnconfirmedVisitorCleanupService', () => {
  const deleteMany = jest.fn();
  const service = new UnconfirmedVisitorCleanupService({
    person: { deleteMany },
  } as never);

  beforeEach(() => deleteMany.mockReset());

  it('only targets unconfirmed, untouched visitors older than 24h', async () => {
    deleteMany.mockResolvedValue({ count: 2 });
    const now = new Date('2026-12-07T12:00:00Z');

    await expect(service.cleanup(now)).resolves.toBe(2);

    const args = deleteMany.mock.calls[0] as [
      { where: Prisma.PersonWhereInput },
    ];
    const where = args[0].where;
    expect(where).toMatchObject({
      namesConfirmed: false,
      membershipStatus: MembershipStatus.VISITOR,
      userId: null,
      pinHash: null,
      registrations: { none: {} },
      relationshipsFrom: { none: {} },
    });
    expect((where.createdAt as Prisma.DateTimeFilter).lt).toEqual(
      new Date(now.getTime() - UNCONFIRMED_VISITOR_TTL_MS),
    );
    expect(where.OR).toEqual([
      { profileTokenExpiresAt: null },
      { profileTokenExpiresAt: { lt: now } },
    ]);
  });

  it('swallows errors in the cron handler', async () => {
    deleteMany.mockRejectedValue(new Error('db down'));
    await expect(service.handleCron()).resolves.toBeUndefined();
  });
});
