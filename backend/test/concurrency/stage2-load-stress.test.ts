import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { ReservationExpiryService } from '../../src/modules/bookings/reservation-expiry.service';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { GeneralAdmissionInventoryService } from '../../src/modules/inventory/inventory.service';
import { SimulatedGatewayAdapter } from '../../src/modules/payments/simulated-gateway.adapter';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from '../integration/db-helpers';

describe('Stage 1 & Stage 2 High-Concurrency Load & Stress Tests (PostgreSQL)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let eventBus: InMemoryDomainEventBus;
  let gateway: SimulatedGatewayAdapter;
  let adminToken: string;
  let userTokens: string[];

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    eventBus = new InMemoryDomainEventBus();
    gateway = new SimulatedGatewayAdapter(env.PAYMENT_WEBHOOK_SECRET);
    await resetDatabase(prisma);

    const app = buildApp();
    const hasher = new BcryptPasswordHasher(4);
    await prisma.user.create({
      data: {
        name: 'Load Admin',
        email: 'admin@loadtest.test',
        passwordHash: await hasher.hash('AdminPass123!'),
        role: 'ADMIN',
      },
    });

    adminToken = (
      await request(app).post('/api/auth/login').send({
        email: 'admin@loadtest.test',
        password: 'AdminPass123!',
      })
    ).body.token;

    // Pre-register 10 users to simulate concurrent multi-user load
    userTokens = [];
    for (let i = 0; i < 10; i += 1) {
      const reg = await request(app).post('/api/auth/register').send({
        name: `Load User ${i}`,
        email: `loaduser${i}@loadtest.test`,
        password: 'Password123!',
      });
      userTokens.push(reg.body.token as string);
    }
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
      paymentProvider: gateway,
    });
  }

  async function createEvent(code: string, seatsAvailable: number, priceMinor = 50000) {
    const app = buildApp();
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: `Load Event ${code}`,
        venue: 'Bengaluru Arena',
        category: 'Technology',
        startsAt: '2026-12-28T18:00:00.000Z',
        priceMinor,
        seatsAvailable,
      });
    return res.body.event as { id: string };
  }

  it('load test: 120 mixed instant bookings (1 ticket) and reservations (2 tickets) on 25 seats never oversell', async () => {
    const app = buildApp();
    const event = await createEvent('LOAD-MIX-25', 25);

    const requests = Array.from({ length: 120 }, (_, i) => {
      const token = userTokens[i % userTokens.length]!;
      if (i % 2 === 0) {
        return request(app)
          .post('/api/bookings')
          .set('Authorization', `Bearer ${token}`)
          .send({ eventId: event.id, tickets: 1 });
      }
      return request(app)
        .post('/api/bookings/reserve')
        .set('Authorization', `Bearer ${token}`)
        .send({ eventId: event.id, tickets: 2 });
    });

    const responses = await Promise.all(requests);
    const serverErrors = responses.filter((r) => r.status >= 500);
    expect(serverErrors).toHaveLength(0);

    const dbEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(dbEvent.seatsAvailable).toBeGreaterThanOrEqual(0);

    const bookings = await prisma.booking.findMany({
      where: { eventId: event.id, status: { in: ['CONFIRMED', 'RESERVED'] } },
    });
    const totalAllocated = bookings.reduce((sum, b) => sum + b.tickets, 0);
    expect(totalAllocated + dbEvent.seatsAvailable).toBe(25);
    expect(totalAllocated).toBe(25);
    expect(dbEvent.seatsAvailable).toBe(0);
  }, 45_000);

  it('stress test: concurrent identical Idempotency-Key on payment initiation produces exactly 1 payment without 500s', async () => {
    const app = buildApp();
    const event = await createEvent('STRESS-PAY-IDEM', 10);
    const token = userTokens[0]!;

    const reserveRes = await request(app)
      .post('/api/bookings/reserve')
      .set('Authorization', `Bearer ${token}`)
      .send({ eventId: event.id, tickets: 2 });
    const bookingId = reserveRes.body.booking.id as string;

    const responses = await Promise.all(
      Array.from({ length: 15 }, () =>
        request(app)
          .post(`/api/bookings/${bookingId}/payments`)
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', 'storm-pay-key-1'),
      ),
    );

    expect(responses.filter((r) => r.status >= 500)).toHaveLength(0);
    expect(responses.every((r) => r.status === 200 || r.status === 201)).toBe(true);

    const paymentIds = new Set(responses.map((r) => r.body.payment?.id).filter(Boolean));
    expect(paymentIds.size).toBe(1);

    const dbPayments = await prisma.payment.count({ where: { bookingId } });
    expect(dbPayments).toBe(1);
  });

  it('stress test: concurrent partial refunds respect remaining balance and identical Idempotency-Key never produces 500s', async () => {
    const app = buildApp();
    const event = await createEvent('STRESS-REFUND', 10, 50000);
    const token = userTokens[0]!;

    const reserveRes = await request(app)
      .post('/api/bookings/reserve')
      .set('Authorization', `Bearer ${token}`)
      .send({ eventId: event.id, tickets: 2 });
    const bookingId = reserveRes.body.booking.id as string;

    const payRes = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'pay-for-refund-stress');

    const whBody = JSON.stringify({
      eventId: 'wh-stress-confirm',
      eventType: 'payment.succeeded',
      providerReference: payRes.body.payment.providerReference,
    });
    await request(app)
      .post('/api/webhooks/payments/SIMULATED_GATEWAY')
      .set('x-webhook-signature', gateway.signWebhookPayload(whBody))
      .set('Content-Type', 'application/json')
      .send(whBody);

    // 1) 10 concurrent identical refund requests with same key
    const idemRefunds = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(`/api/bookings/${bookingId}/refunds`)
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', 'storm-refund-key')
          .send({ amountMinor: 40000, reason: 'Partial refund storm' }),
      ),
    );
    expect(idemRefunds.filter((r) => r.status >= 500)).toHaveLength(0);
    expect(idemRefunds.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(new Set(idemRefunds.map((r) => r.body.refund?.id)).size).toBe(1);

    // 2) 10 concurrent 40,000-minor partial refunds with distinct keys (only 60,000 remaining -> at most 1 more can succeed!)
    const overRefundRace = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        request(app)
          .post(`/api/bookings/${bookingId}/refunds`)
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', `race-refund-${idx}`)
          .send({ amountMinor: 40000, reason: 'Concurrent partial refund' }),
      ),
    );
    expect(overRefundRace.filter((r) => r.status >= 500)).toHaveLength(0);
    expect(overRefundRace.filter((r) => r.status === 201)).toHaveLength(1);
    expect(overRefundRace.filter((r) => r.status === 422)).toHaveLength(9);

    const allRefunds = await prisma.refund.findMany({ where: { bookingId } });
    const totalRefunded = allRefunds.reduce((sum, r) => sum + r.amountMinor, 0);
    expect(totalRefunded).toBe(80000);
    expect(totalRefunded).toBeLessThanOrEqual(100000);
  });

  it('stress test: 20 concurrent webhook deliveries + concurrent reservation expiry sweeps stay consistent', async () => {
    const app = buildApp();
    const event = await createEvent('STRESS-WH-EXP', 20);

    // Create 5 reservations for expiry stress test and 1 reservation for webhook storm
    const expBookings = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        request(app)
          .post('/api/bookings/reserve')
          .set('Authorization', `Bearer ${userTokens[idx]!}`)
          .send({ eventId: event.id, tickets: 2 }),
      ),
    );
    expect(expBookings.every((r) => r.status === 201)).toBe(true);

    const activeReserve = await request(app)
      .post('/api/bookings/reserve')
      .set('Authorization', `Bearer ${userTokens[6]!}`)
      .send({ eventId: event.id, tickets: 3 });
    const activeBookingId = activeReserve.body.booking.id as string;

    const payRes = await request(app)
      .post(`/api/bookings/${activeBookingId}/payments`)
      .set('Authorization', `Bearer ${userTokens[6]!}`)
      .set('Idempotency-Key', 'wh-storm-pay');

    // Advance time past expiry for all 6 reservations, then run webhook storm BEFORE expiry vs simultaneous expiry
    // First test 20 simultaneous webhooks on the active booking before expiry
    const whBody = JSON.stringify({
      eventId: 'wh-storm-evt-1',
      eventType: 'payment.succeeded',
      providerReference: payRes.body.payment.providerReference,
    });
    const sig = gateway.signWebhookPayload(whBody);

    const whStorm = await Promise.all(
      Array.from({ length: 20 }, () =>
        request(app)
          .post('/api/webhooks/payments/SIMULATED_GATEWAY')
          .set('x-webhook-signature', sig)
          .set('Content-Type', 'application/json')
          .send(whBody),
      ),
    );
    expect(whStorm.filter((r) => r.status >= 500)).toHaveLength(0);
    expect(whStorm.every((r) => r.status === 200)).toBe(true);
    expect(whStorm.filter((r) => r.body.duplicate === false)).toHaveLength(1);
    expect(whStorm.filter((r) => r.body.duplicate === true)).toHaveLength(19);

    // Advance clock past TTL and run 5 overlapping expiry sweeps -> only the 5 unconfirmed reservations expire, 10 seats restored
    clock.advanceMs(16 * 60 * 1000);
    const expiryService = new ReservationExpiryService(
      prisma,
      new GeneralAdmissionInventoryService(prisma),
      clock,
      eventBus,
    );
    const sweeps = await Promise.all(
      Array.from({ length: 5 }, () => expiryService.expireExpiredReservations()),
    );
    const totalExpired = sweeps.reduce((sum, s) => sum + s.expiredCount, 0);
    expect(totalExpired).toBe(5);

    const dbEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    // 20 initial - 3 confirmed = 17 seats remaining!
    expect(dbEvent.seatsAvailable).toBe(17);
  });
});
