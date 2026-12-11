import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BookingLifecycle } from '../../src/modules/bookings/booking-lifecycle';
import { PrismaBookingPaymentCoordinator } from '../../src/modules/bookings/booking-payment-coordinator';
import { ReservationExpiryService } from '../../src/modules/bookings/reservation-expiry.service';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { GeneralAdmissionInventoryService } from '../../src/modules/inventory/inventory.service';
import { PrismaPaymentsRepository } from '../../src/modules/payments/payments.repository';
import { PaymentsService } from '../../src/modules/payments/payments.service';
import { SimulatedGatewayAdapter } from '../../src/modules/payments/simulated-gateway.adapter';
import { AuthorizationService } from '../../src/shared/authorization/policy';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('Stage 2 M9: Reservations, Expiry Job, and Payment Lifecycle (PostgreSQL)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let eventBus: InMemoryDomainEventBus;
  let adminToken: string;
  let userToken: string;
  let otherUserToken: string;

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

    userToken = (
      await request(app).post('/api/auth/register').send({
        name: 'Buyer One',
        email: 'buyer1@eventhub.test',
        password: 'Password123!',
      })
    ).body.token;

    otherUserToken = (
      await request(app).post('/api/auth/register').send({
        name: 'Buyer Two',
        email: 'buyer2@eventhub.test',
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

  async function createEvent(code = 'RESV-01', seats = 10) {
    const app = buildApp();
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: `Event ${code}`,
        venue: 'Bengaluru',
        category: 'Music',
        startsAt: '2026-12-28T18:00:00.000Z',
        priceMinor: 50000,
        seatsAvailable: seats,
      });
    return res.body.event as { id: string };
  }

  it('creates temporary RESERVED booking, initiates idempotent payment, and confirms on payment success', async () => {
    const app = buildApp();
    const event = await createEvent('RESV-PAY-1', 10);

    const reserveRes = await request(app)
      .post('/api/bookings/reserve')
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'resv-key-1')
      .send({ eventId: event.id, tickets: 2 });

    expect(reserveRes.status).toBe(201);
    expect(reserveRes.body.booking.status).toBe('RESERVED');
    expect(reserveRes.body.booking.expiresAt).toBe('2026-12-20T10:15:00.000Z');
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
    ).toBe(8);

    const bookingId = reserveRes.body.booking.id as string;

    // Ownership enforced on payment initiation
    const forbiddenPay = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${otherUserToken}`)
      .set('Idempotency-Key', 'pay-key-1');
    expect(forbiddenPay.status).toBe(403);

    // Owner initiates payment
    const payRes = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'pay-key-1');

    expect(payRes.status).toBe(201);
    expect(payRes.body.payment.paymentStatus).toBe('PENDING');
    expect(payRes.body.payment.amountMinor).toBe(100000);
    expect(payRes.body.payment.currencyCode).toBe('INR');
    expect(payRes.body.payment.providerReference).toBeTruthy();

    // Booking transitioned to PENDING_PAYMENT
    const pendingBooking = await prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
    });
    expect(pendingBooking.status).toBe('PENDING_PAYMENT');

    // Duplicate payment initiation with same Idempotency-Key replays existing payment
    const replayPay = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'pay-key-1');
    expect(replayPay.status).toBe(200);
    expect(replayPay.body.payment.id).toBe(payRes.body.payment.id);

    // Process payment success through PaymentsService
    const paymentsService = new PaymentsService(
      new PrismaPaymentsRepository(prisma),
      new SimulatedGatewayAdapter('test-webhook-secret'),
      new AuthorizationService(),
      clock,
      eventBus,
      (fn) => prisma.$transaction((tx) => fn(tx)),
      new PrismaBookingPaymentCoordinator(prisma),
      new BookingLifecycle(),
    );

    const confirmed = await paymentsService.processPaymentOutcome({
      provider: payRes.body.payment.provider,
      providerReference: payRes.body.payment.providerReference,
      outcome: 'SUCCEEDED',
    });

    expect(confirmed.payment.paymentStatus).toBe('SUCCEEDED');
    expect(confirmed.bookingStatus).toBe('CONFIRMED');

    // Payment history endpoint returns attempts for owner
    const listPay = await request(app)
      .get(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(listPay.status).toBe(200);
    expect(listPay.body.items).toHaveLength(1);
    expect(listPay.body.items[0].paymentStatus).toBe('SUCCEEDED');
  });

  it('blocks payment on expired reservation and releases inventory exactly once via concurrent expiry job', async () => {
    const app = buildApp();
    const event = await createEvent('RESV-EXP-1', 10);

    const reserveRes = await request(app)
      .post('/api/bookings/reserve')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 3 });
    const bookingId = reserveRes.body.booking.id as string;

    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
    ).toBe(7);

    // Advance Clock past 15-minute reservation TTL
    clock.advanceMs(15 * 60 * 1000 + 1000);

    // Even before the background sweep runs, expired reservations cannot be paid
    const latePayInit = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'late-pay');
    expect(latePayInit.status).toBe(422);
    expect(latePayInit.body.error.code).toBe('RESERVATION_EXPIRED');

    // Run two overlapping expiry jobs concurrently -> inventory must only be restored once
    const expiryService = new ReservationExpiryService(
      prisma,
      new GeneralAdmissionInventoryService(prisma),
      clock,
      eventBus,
    );

    const [run1, run2] = await Promise.all([
      expiryService.expireExpiredReservations(),
      expiryService.expireExpiredReservations(),
    ]);

    expect(run1.expiredCount + run2.expiredCount).toBe(1);
    expect(
      (await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).status,
    ).toBe('EXPIRED');
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
    ).toBe(10);
  });

  it('handles failed payments with retry and rejects late payment success on expired booking', async () => {
    const app = buildApp();
    const event = await createEvent('RESV-FAIL-1', 10);

    const reserveRes = await request(app)
      .post('/api/bookings/reserve')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 2 });
    const bookingId = reserveRes.body.booking.id as string;

    const pay1 = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'attempt-1');

    const paymentsService = new PaymentsService(
      new PrismaPaymentsRepository(prisma),
      new SimulatedGatewayAdapter('test-webhook-secret'),
      new AuthorizationService(),
      clock,
      eventBus,
      (fn) => prisma.$transaction((tx) => fn(tx)),
      new PrismaBookingPaymentCoordinator(prisma),
      new BookingLifecycle(),
    );

    // First attempt fails -> booking stays PENDING_PAYMENT
    const failed = await paymentsService.processPaymentOutcome({
      provider: pay1.body.payment.provider,
      providerReference: pay1.body.payment.providerReference,
      outcome: 'FAILED',
      failureReason: 'Card declined',
    });
    expect(failed.payment.paymentStatus).toBe('FAILED');
    expect(failed.bookingStatus).toBe('PENDING_PAYMENT');

    // User initiates second attempt
    const pay2 = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'attempt-2');
    expect(pay2.status).toBe(201);

    // Reservation expires before second attempt completes
    clock.advanceMs(16 * 60 * 1000);
    const expiryService = new ReservationExpiryService(
      prisma,
      new GeneralAdmissionInventoryService(prisma),
      clock,
      eventBus,
    );
    await expiryService.expireExpiredReservations();

    // Late payment callback arrives after expiry -> must NOT silently confirm expired booking
    await expect(
      paymentsService.processPaymentOutcome({
        provider: pay2.body.payment.provider,
        providerReference: pay2.body.payment.providerReference,
        outcome: 'SUCCEEDED',
      }),
    ).rejects.toThrow(/expired|inactive/i);

    expect(
      (await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })).status,
    ).toBe('EXPIRED');
    expect(
      (await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
    ).toBe(10);
  });
});
