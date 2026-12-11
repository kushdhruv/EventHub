import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('Booking History, Cancellation, and Idempotency (PostgreSQL integration)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let eventBus: InMemoryDomainEventBus;
  let adminToken: string;
  let userAToken: string;
  let userBToken: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    eventBus = new InMemoryDomainEventBus();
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

    userAToken = (
      await request(app).post('/api/auth/register').send({
        name: 'User A',
        email: 'usera@eventhub.test',
        password: 'Password123!',
      })
    ).body.token;

    userBToken = (
      await request(app).post('/api/auth/register').send({
        name: 'User B',
        email: 'userb@eventhub.test',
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
      eventBus,
    });
  }

  async function createEvent(
    code: string,
    seats = 10,
    priceMinor = 50000,
    startsAt = '2026-12-25T18:00:00.000Z',
  ) {
    const app = buildApp();
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: `Event ${code}`,
        venue: 'Bengaluru',
        category: 'Music',
        startsAt,
        priceMinor,
        seatsAvailable: seats,
      });
    return res.body.event as { id: string };
  }

  it('returns user booking history sorted newest first, keeps cancelled bookings visible, and enforces ownership', async () => {
    const app = buildApp();
    const ev1 = await createEvent('HIST-1', 10, 40000);
    const ev2 = await createEvent('HIST-2', 10, 80000);

    const b1 = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ eventId: ev1.id, tickets: 1 });

    clock.advanceMs(60_000);

    const b2 = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ eventId: ev2.id, tickets: 2 });

    // User B books ev1 too
    await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ eventId: ev1.id, tickets: 1 });

    // Cancel b1
    await request(app)
      .post(`/api/bookings/${b1.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${userAToken}`);

    // User A history: newest first (b2, then b1), includes event details, cancelled booking visible
    const histRes = await request(app)
      .get('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`);

    expect(histRes.status).toBe(200);
    expect(histRes.body.items).toHaveLength(2);
    expect(histRes.body.items[0].id).toBe(b2.body.booking.id);
    expect(histRes.body.items[0].event.code).toBe('HIST-2');
    expect(histRes.body.items[0].totalPriceMinor).toBe(160000);
    expect(histRes.body.items[1].id).toBe(b1.body.booking.id);
    expect(histRes.body.items[1].status).toBe('CANCELLED');

    // User B cannot view or cancel User A's booking
    const forbiddenGet = await request(app)
      .get(`/api/bookings/${b2.body.booking.id}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(forbiddenGet.status).toBe(403);

    const forbiddenCancel = await request(app)
      .post(`/api/bookings/${b2.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(forbiddenCancel.status).toBe(403);
  });

  it('cancels confirmed booking once, restores inventory, emits event, and rejects post-start cancellation', async () => {
    const app = buildApp();
    const ev = await createEvent('CANC-1', 10, 50000);
    const cancelledEvents: string[] = [];
    eventBus.subscribe('booking.cancelled', (e) => {
      cancelledEvents.push(`${e.payload.bookingId}:${e.payload.restoredTickets}`);
    });

    const bookRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ eventId: ev.id, tickets: 4 });

    const bookingId = bookRes.body.booking.id as string;
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).seatsAvailable).toBe(6);

    const cancelRes = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userAToken}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.booking.status).toBe('CANCELLED');
    expect(cancelRes.body.booking.cancelledAt).toBe('2026-12-20T10:00:00.000Z');
    expect(cancelRes.body.refund).toBeUndefined();
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).seatsAvailable).toBe(10);
    expect(cancelledEvents).toEqual([`${bookingId}:4`]);

    // Second cancel rejected without restoring inventory again
    const dupCancel = await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(dupCancel.status).toBe(409);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).seatsAvailable).toBe(10);

    // Booking after event start cannot be cancelled
    const soonEv = await createEvent(
      'CANC-SOON',
      10,
      50000,
      '2026-12-20T10:30:00.000Z',
    );
    const b2 = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ eventId: soonEv.id, tickets: 1 });

    clock.setNow(new Date('2026-12-20T10:30:00.000Z'));
    const lateCancel = await request(app)
      .post(`/api/bookings/${b2.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(lateCancel.status).toBe(422);
    expect(lateCancel.body.error.code).toBe('EVENT_ALREADY_STARTED');
  });

  it('protects duplicate bookings with Idempotency-Key and rejects mismatched payload reuse', async () => {
    const app = buildApp();
    const ev = await createEvent('IDEM-1', 10, 50000);

    const first = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`)
      .set('Idempotency-Key', 'idem-key-123')
      .send({ eventId: ev.id, tickets: 2 });

    expect(first.status).toBe(201);

    const replay = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`)
      .set('Idempotency-Key', 'idem-key-123')
      .send({ eventId: ev.id, tickets: 2 });

    expect(replay.status).toBe(200);
    expect(replay.body.booking.id).toBe(first.body.booking.id);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).seatsAvailable).toBe(8);

    // Same key with different ticket count must be rejected
    const mismatch = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`)
      .set('Idempotency-Key', 'idem-key-123')
      .send({ eventId: ev.id, tickets: 3 });

    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error.code).toBe('IDEMPOTENCY_KEY_MISMATCH');

    // Different user can use same Idempotency-Key independently
    const otherUser = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userBToken}`)
      .set('Idempotency-Key', 'idem-key-123')
      .send({ eventId: ev.id, tickets: 1 });

    expect(otherUser.status).toBe(201);
    expect(otherUser.body.booking.id).not.toBe(first.body.booking.id);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).seatsAvailable).toBe(7);
  });
});
