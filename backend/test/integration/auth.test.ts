import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { createAuthMiddleware } from '../../src/modules/identity/auth.middleware';
import { IdentityService } from '../../src/modules/identity/identity.service';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { JwtTokenService } from '../../src/modules/identity/token-service';
import { PrismaUsersRepository } from '../../src/modules/users/users.repository';
import { UsersService } from '../../src/modules/users/users.service';
import { FixedClock } from '../../src/shared/clock/clock';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('Auth API (PostgreSQL integration)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  function buildApp() {
    return createConfiguredApp({
      prisma,
      env,
      clock,
      logger: createLogger('silent'),
    });
  }

  it('registers a user with normalized email, forces USER role, and logs in', async () => {
    const app = buildApp();

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Priya Sharma',
      email: '  Priya.Sharma@Example.com ',
      password: 'Password123!',
      role: 'ADMIN', // must be ignored
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.user.email).toBe('priya.sharma@example.com');
    expect(regRes.body.user.role).toBe('USER');
    expect(regRes.body.user.passwordHash).toBeUndefined();
    expect(regRes.body.token).toBeTruthy();

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'PRIYA.SHARMA@EXAMPLE.COM',
      password: 'Password123!',
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.id).toBe(regRes.body.user.id);
    expect(loginRes.body.token).toBeTruthy();

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('priya.sharma@example.com');
  });

  it('rejects duplicate normalized email and invalid payloads', async () => {
    const app = buildApp();

    await request(app).post('/api/auth/register').send({
      name: 'First User',
      email: 'dup@example.com',
      password: 'Password123!',
    });

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Second User',
      email: 'DUP@EXAMPLE.COM',
      password: 'Password123!',
    });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

    const badRes = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: '123',
    });

    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects missing, invalid, and 1-hour expired Bearer tokens', async () => {
    const app = buildApp();

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Expiry Tester',
      email: 'expiry@example.com',
      password: 'Password123!',
    });

    const missingRes = await request(app).get('/api/auth/me');
    expect(missingRes.status).toBe(401);

    const invalidRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.token.here');
    expect(invalidRes.status).toBe(401);

    clock.advanceMs(3601 * 1000);
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${regRes.body.token}`);
    expect(expiredRes.status).toBe(401);
  });

  it('verifies ADMIN permission against PostgreSQL even with a forged ADMIN token claim', async () => {
    const usersRepo = new PrismaUsersRepository(prisma);
    const usersService = new UsersService(usersRepo);
    const passwordHasher = new BcryptPasswordHasher(4);
    const tokenService = new JwtTokenService(env.JWT_SECRET, 3600, clock);
    const identityService = new IdentityService(
      usersService,
      passwordHasher,
      tokenService,
    );
    const { authenticate, requireAdmin } = createAuthMiddleware(
      tokenService,
      identityService,
    );

    const user = await usersService.createUser({
      name: 'Normal User',
      email: 'normal@example.com',
      passwordHash: await passwordHasher.hash('Password123!'),
      role: 'USER',
    });

    const forgedToken = tokenService.sign({ userId: user.id, role: 'ADMIN' });

    const req = {
      header: (name: string) =>
        name.toLowerCase() === 'authorization' ? `Bearer ${forgedToken}` : undefined,
    } as never;
    const nextCalls: unknown[] = [];

    await authenticate(req, {} as never, (err?: unknown) => nextCalls.push(err));
    expect(nextCalls[0]).toBeUndefined();

    await requireAdmin(req, {} as never, (err?: unknown) => nextCalls.push(err));
    expect(nextCalls[1]).toBeInstanceOf(Error);
    expect((nextCalls[1] as { statusCode: number }).statusCode).toBe(403);
  });
});
