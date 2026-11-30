import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CONTACT_ALREADY_REGISTERED_CODE,
  CONTACT_ALREADY_REGISTERED_MESSAGE,
} from './people.constants';

/** Which of the caller's own submitted values is already in use. */
export type ContactField = 'email' | 'phone';

/**
 * The 409 thrown when a submitted email or phone belongs to another person.
 *
 * `field` names only which of the caller's own values is taken, never who it
 * belongs to. When it cannot be determined it is omitted, never guessed.
 */
export function contactConflict(field?: ContactField): ConflictException {
  return new ConflictException({
    message: CONTACT_ALREADY_REGISTERED_MESSAGE,
    code: CONTACT_ALREADY_REGISTERED_CODE,
    ...(field ? { field } : {}),
  });
}

/**
 * Works out which contact field a P2002 unique-constraint error is about.
 *
 * MySQL reports the index name as a string (`people_church_id_email_key`);
 * other providers report an array of field names (`['churchId', 'email']`).
 * Returns undefined when the target names neither field, or both.
 */
export function contactFieldFromP2002(
  error: unknown,
): ContactField | undefined {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return undefined;
  }

  const target: unknown = error.meta?.target;
  const text = (
    Array.isArray(target)
      ? target.join(' ')
      : typeof target === 'string'
        ? target
        : ''
  ).toLowerCase();

  const email = text.includes('email');
  const phone = text.includes('phone');
  if (email && !phone) return 'email';
  if (phone && !email) return 'phone';
  return undefined;
}
