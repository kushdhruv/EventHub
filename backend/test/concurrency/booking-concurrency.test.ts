import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { FixedClock } from '../../src/shared/clock/clock';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from '../integration/db-helpers';

describe('Booking & Cancellation Concurrency (PostgreSQL)', () => {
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
        name: 'Concurrent Buyer',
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

  async function createEvent(code: string, seatsAvailable: number) {
    const app = buildApp();
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: `Concurrency Event ${code}`,
        venue: 'Bengaluru',
        category: 'Technology',
        startsAt: '2026-12-25T18:00:00.000Z',
        priceMinor: 50000,
        seatsAvailable,
      });
    return res.body.event as { id: string };
  }

  it('acceptance test: 100 overlapping 1-ticket requests for 5 seats yield exactly 5 bookings and 0 remaining seats', async () => {
    const app = buildApp();
    const event = await createEvent('CONC-100-5', 5);

    const responses = await Promise.all(
      Array.from({ length: 100 }, () =>
        request(app)
          .post('/api/bookings')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ eventId: event.id, tickets: 1 }),
      ),
    );

    const succeeded = responses.filter((r) => r.status === 201);
    const rejected = responses.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(5);
    expect(rejected).toHaveLength(95);

    const dbEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(dbEvent.seatsAvailable).toBe(0);

    const confirmedCount = await prisma.booking.count({
      where: { eventId: event.id, status: 'CONFIRMED' },
    });
    expect(confirmedCount).toBe(5);
  }, 30_000);

  it('handles concurrent last-ticket contention safely', async () => {
    const app = buildApp();
    const event = await createEvent('CONC-LAST-1', 1);

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        request(app)
          .post('/api/bookings')
          .set('Authorization', `Bearer ${userToken}`)
          .send({ eventId: event.id, tickets: 1 }),
      ),
    );

    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(19);
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
    ).toBe(0);
  });

  it('concurrent cancellation restores inventory exactly once', async () => {
    const app = buildApp();
    const event = await createEvent('CONC-CANCEL', 10);

    const bookRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 3 });

    const bookingId = bookRes.body.booking.id as string;
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
    ).toBe(7);

    const cancelResponses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(`/api/bookings/${bookingId}/cancel`)
          .set('Authorization', `Bearer ${userToken}`),
      ),
    );

    expect(cancelResponses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(cancelResponses.filter((r) => r.status === 409)).toHaveLength(9);

    const dbEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(dbEvent.seatsAvailable).toBe(10);
  });

  it('concurrent requests sharing the same Idempotency-Key create only 1 booking', async () => {
    const app = buildApp();
    const event = await createEvent('CONC-IDEM', 10);

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post('/api/bookings')
          .set('Authorization', `Bearer ${userToken}`)
          .set('Idempotency-Key', 'concurrent-idem-key')
          .send({ eventId: event.id, tickets: 2 }),
      ),
    );

    const bookingIds = new Set(responses.map((r) => r.body.booking?.id).filter(Boolean));
    expect(bookingIds.size).toBe(1);
    expect(responses.every((r) => r.status === 201 || r.status === 200)).toBe(true);

    const dbEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(dbEvent.seatsAvailable).toBe(8);

    const bookingCount = await prisma.booking.count({ where: { eventId: event.id } });
    expect(bookingCount).toBe(1);
  });
});
