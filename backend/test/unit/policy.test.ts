import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../../src/shared/errors/app-error';
import {
  AuthorizationService,
  type AuthSubject,
} from '../../src/shared/authorization/policy';

describe('Centralized AuthorizationService', () => {
  const authz = new AuthorizationService();
  const user: AuthSubject = { userId: 'user-1', role: 'USER' };
  const otherUser: AuthSubject = { userId: 'user-2', role: 'USER' };
  const admin: AuthSubject = { userId: 'admin-1', role: 'ADMIN' };

  it('allows USER to book events and manage their own bookings', () => {
    expect(authz.can(user, 'event:book')).toBe(true);
    expect(authz.can(user, 'booking:read', { ownerUserId: 'user-1' })).toBe(true);
    expect(authz.can(user, 'booking:cancel', { ownerUserId: 'user-1' })).toBe(true);
  });

  it('denies USER from viewing or cancelling another user booking', () => {
    expect(authz.can(user, 'booking:read', { ownerUserId: otherUser.userId })).toBe(false);
    expect(() =>
      authz.assertCan(user, 'booking:cancel', { ownerUserId: otherUser.userId }),
    ).toThrow(ForbiddenError);
  });

  it('denies USER from managing events, while allowing ADMIN', () => {
    expect(authz.can(user, 'event:manage')).toBe(false);
    expect(authz.can(admin, 'event:manage')).toBe(true);
  });
});
