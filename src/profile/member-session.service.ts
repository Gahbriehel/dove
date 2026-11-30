import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** The claims a member token needs for a session check. */
export interface MemberSessionClaims {
  sub?: string;
  churchId?: string;
  /** Session version the token was issued with. Absent on older tokens (= 0). */
  sv?: number;
}

/**
 * Member session revocation, stored in the database so it survives restarts.
 *
 * Every member token carries the person's `memberSessionVersion` as `sv`.
 * Signing out increments the version, which invalidates every token issued
 * before it, on every device, including the older tokens the PWA received
 * from sliding-session refreshes.
 */
@Injectable()
export class MemberSessionService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * True when the token still belongs to a live session: the person exists,
   * is in the token's church, and has not signed out since it was issued.
   */
  async isActive(claims: MemberSessionClaims): Promise<boolean> {
    if (!claims.sub) return false;

    const person = await this.prisma.person.findUnique({
      where: { id: claims.sub },
      select: { churchId: true, memberSessionVersion: true },
    });

    return (
      !!person &&
      person.churchId === claims.churchId &&
      (claims.sv ?? 0) === person.memberSessionVersion
    );
  }

  /** Signs the member out everywhere by invalidating all their tokens. */
  async revokeAll(personId: string): Promise<void> {
    await this.prisma.person.update({
      where: { id: personId },
      data: { memberSessionVersion: { increment: 1 } },
      select: { id: true },
    });
  }
}
