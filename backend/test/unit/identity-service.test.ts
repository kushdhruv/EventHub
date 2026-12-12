import { describe, expect, it } from 'vitest';
import { IdentityService } from '../../src/modules/identity/identity.service';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { JwtTokenService } from '../../src/modules/identity/token-service';
import type { UserRecord, UsersService } from '../../src/modules/users/users.service';
import { FixedClock } from '../../src/shared/clock/clock';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../src/shared/errors/app-error';

class InMemoryUsersService implements Pick<UsersService, 'findByEmail' | 'findById' | 'createUser'> {
  private readonly users: UserRecord[] = [];

  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.email === email) ?? null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.users.find((u) => u.id === id) ?? null;
  }

  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    role?: 'USER' | 'ADMIN';
  }): Promise<UserRecord> {
    if (this.users.some((u) => u.email === input.email)) {
      throw new ConflictError('Email is already registered', 'EMAIL_ALREADY_EXISTS');
    }
    const now = new Date('2026-12-20T10:00:00.000Z');
    const user: UserRecord = {
      id: `user-${this.users.length + 1}`,
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      role: input.role ?? 'USER',
      preferredCurrency: 'INR',
      createdAt: now,
      updatedAt: now,
    };
    this.users.push(user);
    return user;
  }

  promoteToAdmin(userId: string): void {
    const user = this.users.find((u) => u.id === userId);
    if (user) {
      user.role = 'ADMIN';
    }
  }
}

describe('IdentityService', () => {
  function setup() {
    const clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    const usersService = new InMemoryUsersService();
    const passwordHasher = new BcryptPasswordHasher(4);
    const tokenService = new JwtTokenService(
      'test-secret-key-at-least-32-characters-long',
      3600,
      clock,
    );
    const identityService = new IdentityService(
      usersService as unknown as UsersService,
      passwordHasher,
      tokenService,
    );
    return { usersService, identityService, tokenService };
  }

  it('registers a USER with normalized email, hashed password, and never grants ADMIN', async () => {
    const { identityService, usersService } = setup();

    const result = await identityService.register({
      name: 'Alice Dev',
      email: '  Alice.Dev@Example.COM ',
      password: 'Password123!',
    });

    expect(result.user.email).toBe('alice.dev@example.com');
    expect(result.user.role).toBe('USER');
    expect('passwordHash' in result.user).toBe(false);
    expect(result.token).toBeTruthy();

    const stored = await usersService.findByEmail('alice.dev@example.com');
    expect(stored?.passwordHash).not.toBe('Password123!');
  });

  it('rejects duplicate normalized email on registration', async () => {
    const { identityService } = setup();

    await identityService.register({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
    });

    await expect(
      identityService.register({
        name: 'Alice Clone',
        email: 'ALICE@example.com',
        password: 'Password456!',
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('authenticates valid credentials and rejects invalid credentials', async () => {
    const { identityService } = setup();

    await identityService.register({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'SecretPass123!',
    });

    const loggedIn = await identityService.login({
      email: '  BOB@EXAMPLE.COM ',
      password: 'SecretPass123!',
    });

    expect(loggedIn.user.email).toBe('bob@example.com');
    expect(loggedIn.token).toBeTruthy();

    await expect(
      identityService.login({
        email: 'bob@example.com',
        password: 'WrongPassword!',
      }),
    ).rejects.toThrow(UnauthorizedError);

    await expect(
      identityService.login({
        email: 'unknown@example.com',
        password: 'SecretPass123!',
      }),
    ).rejects.toThrow(UnauthorizedError);
  });

  it('verifies ADMIN role against database rather than trusting token claim alone', async () => {
    const { identityService, usersService, tokenService } = setup();

    const reg = await identityService.register({
      name: 'Regular User',
      email: 'regular@example.com',
      password: 'Password123!',
    });

    // Simulate a token carrying a forged/stale ADMIN claim for a USER in DB
    const forgedAdminToken = tokenService.sign({
      userId: reg.user.id,
      role: 'ADMIN',
    });

    const claims = tokenService.verify(forgedAdminToken);
    await expect(identityService.assertAdmin(claims.userId)).rejects.toThrow(
      ForbiddenError,
    );

    usersService.promoteToAdmin(reg.user.id);
    const verified = await identityService.assertAdmin(claims.userId);
    expect(verified.role).toBe('ADMIN');
  });
});
