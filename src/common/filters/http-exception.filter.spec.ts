import { ArgumentsHost } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { HttpExceptionFilter } from './http-exception.filter';
import { contactConflict } from '../../people/contact-conflict';

function run(exception: unknown) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ method: 'PATCH', url: '/api/v1/profile/secret' }),
    }),
  } as unknown as ArgumentsHost;

  new HttpExceptionFilter().catch(exception, host);
  return {
    status: (status.mock.calls as unknown[][])[0][0] as number,
    body: (json.mock.calls as unknown[][])[0][0] as Record<string, unknown>,
  };
}

const p2002 = (target: unknown) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '6.0.0',
    meta: { target },
  });

describe('HttpExceptionFilter contact conflicts', () => {
  it('puts field at the top level next to code for a thrown contactConflict', () => {
    const { status, body } = run(contactConflict('phone'));
    expect(status).toBe(409);
    expect(body).toMatchObject({
      success: false,
      message: 'This email or phone number is already registered.',
      code: 'CONTACT_ALREADY_REGISTERED',
      field: 'phone',
    });
  });

  it('adds no other new keys to the body', () => {
    const { body } = run(contactConflict('email'));
    expect(Object.keys(body).sort()).toEqual(
      [
        'code',
        'error',
        'field',
        'message',
        'path',
        'statusCode',
        'success',
        'timestamp',
      ].sort(),
    );
  });

  it.each([
    ['people_church_id_email_key', 'email'],
    ['people_church_id_phone_key', 'phone'],
    [['churchId', 'phone'], 'phone'],
  ])('maps an uncaught P2002 on %p to field "%s"', (target, field) => {
    const { status, body } = run(p2002(target));
    expect(status).toBe(409);
    expect(body).toMatchObject({
      code: 'CONTACT_ALREADY_REGISTERED',
      field,
    });
  });

  it('omits field for an uncaught P2002 that names both contact fields', () => {
    const { body } = run(p2002(['churchId', 'email', 'phone']));
    expect(body.code).toBe('CONTACT_ALREADY_REGISTERED');
    expect(body).not.toHaveProperty('field');
  });

  it('leaves non-contact P2002 errors unchanged', () => {
    const { status, body } = run(p2002('events_slug_key'));
    expect(status).toBe(409);
    expect(body).not.toHaveProperty('code');
    expect(body).not.toHaveProperty('field');
  });
});
