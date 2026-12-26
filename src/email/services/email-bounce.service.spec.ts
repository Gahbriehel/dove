import type { PrismaService } from '../../prisma/prisma.service';
import type { IEmailService } from '../interfaces/email-service.interface';
import { EmailBounceService } from './email-bounce.service';

describe('EmailBounceService email.delivered', () => {
  const prisma = {
    user: { updateMany: jest.fn() },
    person: { updateMany: jest.fn() },
    emailSendLog: { findUnique: jest.fn() },
    emailBounce: { create: jest.fn() },
  };
  let service: EmailBounceService;

  beforeEach(() => {
    jest.resetAllMocks();
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    prisma.person.updateMany.mockResolvedValue({ count: 0 });
    prisma.emailSendLog.findUnique.mockResolvedValue(null);
    service = new EmailBounceService(
      prisma as unknown as PrismaService,
      {} as IEmailService,
    );
  });

  const deliver = (data: Record<string, unknown>) =>
    service.handleWebhookPayload({ type: 'email.delivered', data });

  const expectedUpdate = (OR: unknown[]) => ({
    where: {
      email: 'someone@example.com',
      emailStatus: { in: ['BOUNCED', 'DROPPED'] },
      OR,
    },
    data: {
      emailStatus: 'DELIVERABLE',
      emailBounceReason: null,
      emailBouncedAt: null,
    },
  });

  it('clears bounces older than the delivered email for users and people', async () => {
    const sentAt = '2026-12-20T10:00:00.000Z';
    await deliver({ to: [' Someone@Example.com '], created_at: sentAt });

    const expected = expectedUpdate([
      { emailBouncedAt: null },
      { emailBouncedAt: { lt: new Date(sentAt) } },
    ]);
    expect(prisma.user.updateMany).toHaveBeenCalledWith(expected);
    expect(prisma.person.updateMany).toHaveBeenCalledWith(expected);
    expect(prisma.emailBounce.create).not.toHaveBeenCalled();
  });

  it('falls back to the send log for the sent time', async () => {
    const createdAt = new Date('2026-12-20T10:00:00.000Z');
    prisma.emailSendLog.findUnique.mockResolvedValue({ createdAt });
    await deliver({ to: ['someone@example.com'], email_id: 'e-1' });

    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expectedUpdate([
        { emailBouncedAt: null },
        { emailBouncedAt: { lt: createdAt } },
      ]),
    );
  });

  it('does not clear a dated bounce when the sent time is unknown', async () => {
    await deliver({ to: ['someone@example.com'], created_at: 'nonsense' });

    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expectedUpdate([{ emailBouncedAt: null }]),
    );
  });

  it('does nothing without a recipient', async () => {
    const result = await deliver({ to: [] });
    expect(result.success).toBe(false);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });
});
