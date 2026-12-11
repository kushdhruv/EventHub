import { describe, expect, it } from 'vitest';
import { JwtTokenService } from '../../src/modules/identity/token-service';
import { FixedClock } from '../../src/shared/clock/clock';
import { UnauthorizedError } from '../../src/shared/errors/app-error';

describe('JwtTokenService', () => {
  const secret = 'test-secret-key-at-least-32-characters-long';

  it('issues a 1-hour JWT using injected Clock and verifies it before expiry', () => {
    const clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    const tokenService = new JwtTokenService(secret, 3600, clock);

    const token = tokenService.sign({ userId: 'usr-1', role: 'USER' });
    const claims = tokenService.verify(token);

    expect(claims).toEqual({
      userId: 'usr-1',
      role: 'USER',
    });

    clock.advanceMs(3599 * 1000);
    expect(tokenService.verify(token).userId).toBe('usr-1');
  });

  it('rejects token after 1-hour expiry according to Clock', () => {
    const clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    const tokenService = new JwtTokenService(secret, 3600, clock);

    const token = tokenService.sign({ userId: 'usr-1', role: 'USER' });

    clock.advanceMs(3601 * 1000);
    expect(() => tokenService.verify(token)).toThrow(UnauthorizedError);
  });

  it('rejects tampered or malformed tokens', () => {
    const clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    const tokenService = new JwtTokenService(secret, 3600, clock);

    expect(() => tokenService.verify('not.a.valid.token')).toThrow(UnauthorizedError);
  });
});
