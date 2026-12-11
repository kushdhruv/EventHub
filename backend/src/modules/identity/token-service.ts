import jwt from 'jsonwebtoken';
import type { UserRole } from '@prisma/client';
import type { Clock } from '../../shared/clock/clock';
import { UnauthorizedError } from '../../shared/errors/app-error';

export interface AccessTokenClaims {
  userId: string;
  role: UserRole;
}

export interface TokenService {
  sign(claims: AccessTokenClaims): string;
  verify(token: string): AccessTokenClaims;
}

interface RawJwtPayload {
  sub?: unknown;
  role?: unknown;
  iat?: unknown;
  exp?: unknown;
}

export function parseDurationSeconds(duration: string): number {
  const trimmed = duration.trim();
  const match = /^(\d+)([smhd]?)$/i.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid duration format: ${duration}`);
  }
  const value = Number(match[1]);
  const unit = (match[2] || 's').toLowerCase();
  const multipliers: Record<string, number> = {
    s: 1,
    m: 60,
    h: 3600,
    d: 86400,
  };
  return value * (multipliers[unit] ?? 1);
}

export class JwtTokenService implements TokenService {
  constructor(
    private readonly secret: string,
    private readonly ttlSeconds: number,
    private readonly clock: Clock,
  ) {}

  sign(claims: AccessTokenClaims): string {
    const issuedAtSeconds = Math.floor(this.clock.now().getTime() / 1000);
    const expiresAtSeconds = issuedAtSeconds + this.ttlSeconds;

    return jwt.sign(
      {
        sub: claims.userId,
        role: claims.role,
        iat: issuedAtSeconds,
        exp: expiresAtSeconds,
      },
      this.secret,
      { algorithm: 'HS256' },
    );
  }

  verify(token: string): AccessTokenClaims {
    try {
      // Ignore jsonwebtoken's wall-clock exp check so our injectable Clock is the sole time source.
      const decoded = jwt.verify(token, this.secret, {
        algorithms: ['HS256'],
        ignoreExpiration: true,
      }) as RawJwtPayload;

      if (
        typeof decoded.sub !== 'string' ||
        (decoded.role !== 'USER' && decoded.role !== 'ADMIN') ||
        typeof decoded.exp !== 'number'
      ) {
        throw new UnauthorizedError('Invalid authentication token');
      }

      const nowSeconds = Math.floor(this.clock.now().getTime() / 1000);
      if (nowSeconds >= decoded.exp) {
        throw new UnauthorizedError('Authentication token has expired');
      }

      return {
        userId: decoded.sub,
        role: decoded.role,
      };
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      throw new UnauthorizedError('Invalid authentication token');
    }
  }
}
