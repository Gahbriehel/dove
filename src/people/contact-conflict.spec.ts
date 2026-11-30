import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { contactConflict, contactFieldFromP2002 } from './contact-conflict';

const p2002 = (meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '6.0.0',
    meta,
  });

describe('contactConflict', () => {
  it.each(['email', 'phone'] as const)('includes field "%s"', (field) => {
    const error = contactConflict(field);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toEqual({
      message: 'This email or phone number is already registered.',
      code: 'CONTACT_ALREADY_REGISTERED',
      field,
    });
  });

  it('omits field entirely (not null) when unknown', () => {
    const response = contactConflict().getResponse() as object;
    expect(response).not.toHaveProperty('field');
    expect(Object.keys(response).sort()).toEqual(['code', 'message']);
  });
});

describe('contactFieldFromP2002', () => {
  it.each([
    ['people_church_id_email_key', 'email'],
    ['people_church_id_phone_key', 'phone'],
    ['PEOPLE_CHURCH_ID_EMAIL_KEY', 'email'],
    [['churchId', 'email'], 'email'],
    [['church_id', 'phone'], 'phone'],
  ])('reads %p as %s', (target, expected) => {
    expect(contactFieldFromP2002(p2002({ target }))).toBe(expected);
  });

  it.each([
    ['people_profile_token_key'],
    [['churchId', 'email', 'phone']],
    [42],
  ])('returns undefined for an unknown or ambiguous target %p', (target) => {
    expect(contactFieldFromP2002(p2002({ target }))).toBeUndefined();
  });

  it('returns undefined when meta is missing', () => {
    expect(contactFieldFromP2002(p2002())).toBeUndefined();
  });

  it('ignores errors that are not a P2002', () => {
    expect(
      contactFieldFromP2002(
        new Prisma.PrismaClientKnownRequestError('Not found', {
          code: 'P2025',
          clientVersion: '6.0.0',
          meta: { target: 'people_church_id_email_key' },
        }),
      ),
    ).toBeUndefined();
    expect(contactFieldFromP2002(new Error('email'))).toBeUndefined();
    expect(contactFieldFromP2002(undefined)).toBeUndefined();
  });
});
