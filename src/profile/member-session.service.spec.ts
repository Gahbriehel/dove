import { PrismaService } from '../prisma/prisma.service';
import { MemberSessionService } from './member-session.service';

describe('MemberSessionService', () => {
  let prisma: { person: { findUnique: jest.Mock; update: jest.Mock } };
  let service: MemberSessionService;

  /** A tiny stand-in for the people table: id -> stored session state. */
  let people: Map<string, { churchId: string; memberSessionVersion: number }>;

  beforeEach(() => {
    people = new Map([
      ['p-1', { churchId: 'church-1', memberSessionVersion: 0 }],
    ]);
    prisma = {
      person: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(people.get(where.id) ?? null),
        ),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: { memberSessionVersion: { increment: number } };
          }) => {
            const row = people.get(where.id)!;
            row.memberSessionVersion += data.memberSessionVersion.increment;
            return Promise.resolve({ id: where.id });
          },
        ),
      },
    };
    service = new MemberSessionService(prisma as unknown as PrismaService);
  });

  const token = (sv?: number) => ({ sub: 'p-1', churchId: 'church-1', sv });

  it('accepts a token issued with the current session version', async () => {
    expect(await service.isActive(token(0))).toBe(true);
  });

  it('accepts older tokens without sv until the member first signs out', async () => {
    expect(await service.isActive(token(undefined))).toBe(true);
    await service.revokeAll('p-1');
    expect(await service.isActive(token(undefined))).toBe(false);
  });

  it('signing out invalidates every earlier token, not just the latest', async () => {
    // Sliding sessions: the PWA has received several tokens, all with sv 0.
    const older = token(0);
    const newer = token(0);

    await service.revokeAll('p-1');

    expect(await service.isActive(older)).toBe(false);
    expect(await service.isActive(newer)).toBe(false);
    // A fresh sign-in gets the new version and works.
    expect(await service.isActive(token(1))).toBe(true);
  });

  it('survives a restart because the state is in the database', async () => {
    await service.revokeAll('p-1');

    const afterRestart = new MemberSessionService(
      prisma as unknown as PrismaService,
    );
    expect(await afterRestart.isActive(token(0))).toBe(false);
  });

  it('rejects tokens for a person who no longer exists', async () => {
    expect(
      await service.isActive({ sub: 'gone', churchId: 'church-1', sv: 0 }),
    ).toBe(false);
  });

  it('rejects tokens whose church does not match the person', async () => {
    expect(
      await service.isActive({ sub: 'p-1', churchId: 'church-2', sv: 0 }),
    ).toBe(false);
  });

  it('rejects tokens with no subject', async () => {
    expect(await service.isActive({ churchId: 'church-1', sv: 0 })).toBe(false);
    expect(prisma.person.findUnique).not.toHaveBeenCalled();
  });
});
