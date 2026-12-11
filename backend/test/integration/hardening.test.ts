import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { GeneralAdmissionInventoryService } from '../../src/modules/inventory/inventory.service';
import { FixedClock } from '../../src/shared/clock/clock';
import { NotFoundError, ValidationError } from '../../src/shared/errors/app-error';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('M7 Security, Validation, and DB Constraint Hardening', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let adminToken: string;
  let userToken: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    await resetDatabase(prisma);

    const app = buildApp();
    const hasher = new BcryptPasswordHasher(4);
    await prisma.user.create({
      data: {
        name: 'Admin',
        email: 'admin@eventhub.test',
        passwordHash: await hasher.hash('AdminPass123!'),
        role: 'ADMIN',
      },
    });

    adminToken = (
      await request(app).post('/api/auth/login').send({
        email: 'admin@eventhub.test',
        password: 'AdminPass123!',
      })
    ).body.token;

    userToken = (
      await request(app).post('/api/auth/register').send({
        name: 'Buyer',
        email: 'buyer@eventhub.test',
        password: 'Password123!',
      })
    ).body.token;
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

  it('rejects malformed UUIDs, invalid query ranges, blank Idempotency-Key, and missing resources cleanly', async () => {
    const app = buildApp();
    const missingUuid = '00000000-0000-4000-8000-000000000000';

    expect(
      (
        await request(app)
          .get('/api/events/not-a-uuid')
          .set('Authorization', `Bearer ${userToken}`)
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .get(`/api/events/${missingUuid}`)
          .set('Authorization', `Bearer ${userToken}`)
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .get('/api/events')
          .query({ minPriceMinor: 50000, maxPriceMinor: 10000 })
          .set('Authorization', `Bearer ${userToken}`)
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .get('/api/events')
          .query({
            startsFrom: '2026-12-30T00:00:00.000Z',
            startsTo: '2026-12-25T00:00:00.000Z',
          })
          .set('Authorization', `Bearer ${userToken}`)
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .get(`/api/bookings/${missingUuid}`)
          .set('Authorization', `Bearer ${userToken}`)
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .post(`/api/bookings/${missingUuid}/cancel`)
          .set('Authorization', `Bearer ${userToken}`)
      ).status,
    ).toBe(404);

    expect(
      (
        await request(app)
          .post('/api/bookings')
          .set('Authorization', `Bearer ${userToken}`)
          .set('Idempotency-Key', '   ')
          .send({ eventId: missingUuid, tickets: 1 })
      ).status,
    ).toBe(400);
  });

  it('enforces PostgreSQL CHECK constraints for inventory, prices, and lowercase emails', async () => {
    const app = buildApp();
    const evRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'CHK-01',
        name: 'Constraint Check Event',
        venue: 'Delhi',
        category: 'Tech',
        startsAt: '2026-12-25T10:00:00.000Z',
        priceMinor: 10000,
        seatsAvailable: 5,
      });

    const eventId = evRes.body.event.id as string;

    const getRes = await request(app)
      .get(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.event.code).toBe('CHK-01');

    // Direct SQL violation of seats_available >= 0 must fail at DB layer
    await expect(
      prisma.$executeRaw`UPDATE events SET seats_available = -1 WHERE id = ${eventId}::uuid`,
    ).rejects.toThrow();

    // Direct SQL violation of price_minor >= 0 must fail at DB layer
    await expect(
      prisma.$executeRaw`UPDATE events SET price_minor = -50 WHERE id = ${eventId}::uuid`,
    ).rejects.toThrow();

    // Direct SQL violation of lowercase email check must fail at DB layer
    await expect(
      prisma.$executeRaw`INSERT INTO users (id, name, email, password_hash, role, updated_at) VALUES (gen_random_uuid(), 'Upper', 'UPPER@EXAMPLE.COM', 'hash', 'USER', NOW())`,
    ).rejects.toThrow();
  });

  it('InventoryService validates quantities and missing event IDs cleanly', async () => {
    const inventory = new GeneralAdmissionInventoryService(prisma);
    const missingUuid = '00000000-0000-4000-8000-000000000000';

    await expect(inventory.getAvailability(missingUuid)).rejects.toThrow(NotFoundError);
    await expect(inventory.increaseInventory(missingUuid, 0)).rejects.toThrow(ValidationError);
    await expect(inventory.increaseInventory(missingUuid, 5)).rejects.toThrow(NotFoundError);
    await expect(
      inventory.reserveInventory(missingUuid, 0, clock.now()),
    ).rejects.toThrow(ValidationError);
    await expect(
      inventory.reserveInventory(missingUuid, 1, clock.now()),
    ).rejects.toThrow(NotFoundError);
    await expect(inventory.releaseInventory(missingUuid, 0)).rejects.toThrow(ValidationError);
    await expect(inventory.releaseInventory(missingUuid, 1)).rejects.toThrow(NotFoundError);
  });
});
