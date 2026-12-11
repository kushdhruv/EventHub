import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { SimulatedGatewayAdapter } from '../../src/modules/payments/simulated-gateway.adapter';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('Stage 2 M10: Webhooks, Refunds, and Reconciliation (PostgreSQL)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let eventBus: InMemoryDomainEventBus;
  let gateway: SimulatedGatewayAdapter;
  let adminToken: string;
  let userToken: string;
  let otherUserToken: string;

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
      paymentProvider: gateway,
    });
  }

  async function createReservedBookingAndPayment() {
    const app = buildApp();
    const evRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'M10-EV-01',
        name: 'Commerce Live Concert',
        venue: 'Bengaluru',
        category: 'Music',
        startsAt: '2026-12-28T18:00:00.000Z',
        priceMinor: 50000,
        seatsAvailable: 10,
      });

    const reserveRes = await request(app)
      .post('/api/bookings/reserve')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: evRes.body.event.id, tickets: 2 });

    const bookingId = reserveRes.body.booking.id as string;

    const payRes = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'pay-m10-1');

    return {
      eventId: evRes.body.event.id as string,
      bookingId,
      paymentId: payRes.body.payment.id as string,
      providerReference: payRes.body.payment.providerReference as string,
    };
  }

  it('verifies webhook HMAC signature, confirms booking, and handles duplicate webhooks idempotently', async () => {
    const app = buildApp();
    const { bookingId, providerReference } = await createReservedBookingAndPayment();

    const webhookPayload = {
      eventId: 'wh-evt-100',
      eventType: 'payment.succeeded',
      providerReference,
    };
    const rawBody = JSON.stringify(webhookPayload);
    const validSig = gateway.signWebhookPayload(rawBody);

    // Invalid signature rejected
    const badSigRes = await request(app)
      .post('/api/webhooks/payments/SIMULATED_GATEWAY')
      .set('x-webhook-signature', 'bad-signature')
      .set('Content-Type', 'application/json')
      .send(rawBody);
    expect(badSigRes.status).toBe(401);

    // Valid signature confirms booking & payment
    const okRes = await request(app)
      .post('/api/webhooks/payments/SIMULATED_GATEWAY')
      .set('x-webhook-signature', validSig)
      .set('Content-Type', 'application/json')
      .send(rawBody);

    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({ received: true, duplicate: false });

    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(booking.status).toBe('CONFIRMED');

    // Duplicate webhook delivery (sequential & concurrent) handled idempotently
    const [dup1, dup2] = await Promise.all([
      request(app)
        .post('/api/webhooks/payments/SIMULATED_GATEWAY')
        .set('x-webhook-signature', validSig)
        .set('Content-Type', 'application/json')
        .send(rawBody),
      request(app)
        .post('/api/webhooks/payments/SIMULATED_GATEWAY')
        .set('x-webhook-signature', validSig)
        .set('Content-Type', 'application/json')
        .send(rawBody),
    ]);

    expect(dup1.status).toBe(200);
    expect(dup1.body.duplicate).toBe(true);
    expect(dup2.status).toBe(200);
    expect(dup2.body.duplicate).toBe(true);
  });

  it('supports idempotent partial and full refunds without altering historical booking price, and prevents over-refunds', async () => {
    const app = buildApp();
    const { bookingId, paymentId, providerReference } =
      await createReservedBookingAndPayment();

    // Confirm payment via webhook
    const whBody = JSON.stringify({
      eventId: 'wh-evt-confirm',
      eventType: 'payment.succeeded',
      providerReference,
    });
    await request(app)
      .post('/api/webhooks/payments/SIMULATED_GATEWAY')
      .set('x-webhook-signature', gateway.signWebhookPayload(whBody))
      .set('Content-Type', 'application/json')
      .send(whBody);

    // Cancel booking before refunding (or refund partial then remaining)
    await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);

    // Ownership enforced
    const forbiddenRefund = await request(app)
      .post(`/api/bookings/${bookingId}/refunds`)
      .set('Authorization', `Bearer ${otherUserToken}`)
      .set('Idempotency-Key', 'ref-unauth')
      .send({ amountMinor: 40000, reason: 'Unauthorized attempt' });
    expect(forbiddenRefund.status).toBe(403);

    // Partial refund 40,000 minor (out of 100,000)
    const partialRes = await request(app)
      .post(`/api/bookings/${bookingId}/refunds`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'ref-part-1')
      .send({ amountMinor: 40000, reason: 'Partial refund' });

    expect(partialRes.status).toBe(201);
    expect(partialRes.body.refund.amountMinor).toBe(40000);
    expect(partialRes.body.refund.refundStatus).toBe('PENDING');

    // Duplicate idempotent refund request replays existing refund
    const replayRes = await request(app)
      .post(`/api/bookings/${bookingId}/refunds`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'ref-part-1')
      .send({ amountMinor: 40000, reason: 'Partial refund' });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.refund.id).toBe(partialRes.body.refund.id);

    // Over-refund (> remaining 60,000) rejected
    const overRes = await request(app)
      .post(`/api/bookings/${bookingId}/refunds`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'ref-over')
      .send({ amountMinor: 70000, reason: 'Too much' });
    expect(overRes.status).toBe(422);
    expect(overRes.body.error.code).toBe('REFUND_EXCEEDS_PAYMENT');

    // Remaining 60,000 partial refund succeeds
    const remRes = await request(app)
      .post(`/api/bookings/${bookingId}/refunds`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'ref-part-2')
      .send({ reason: 'Remaining balance' });
    expect(remRes.status).toBe(201);
    expect(remRes.body.refund.amountMinor).toBe(60000);

    // Complete first refund via webhook
    const refWhBody = JSON.stringify({
      eventId: 'wh-ref-1',
      eventType: 'refund.succeeded',
      providerReference: partialRes.body.refund.providerRefundReference,
    });
    const refWhRes = await request(app)
      .post('/api/webhooks/payments/SIMULATED_GATEWAY')
      .set('x-webhook-signature', gateway.signWebhookPayload(refWhBody))
      .set('Content-Type', 'application/json')
      .send(refWhBody);
    expect(refWhRes.status).toBe(200);

    // Historical booking price and original payment remain intact
    const dbBooking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    const dbPayment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    expect(dbBooking.totalPriceMinor).toBe(100000);
    expect(dbPayment.amountMinor).toBe(100000);
    expect(dbPayment.paymentStatus).toBe('SUCCEEDED');

    // Refund history visible to owner
    const listRefunds = await request(app)
      .get(`/api/bookings/${bookingId}/refunds`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(listRefunds.status).toBe(200);
    expect(listRefunds.body.items).toHaveLength(2);
  });

  it('reconciles pending payments and refunds when provider callbacks are delayed or missing', async () => {
    const app = buildApp();
    const { bookingId, providerReference } = await createReservedBookingAndPayment();

    // Non-admin cannot run reconciliation
    const userReconcile = await request(app)
      .post('/api/admin/payments/reconcile')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userReconcile.status).toBe(403);

    // Provider actually succeeded, but webhook was lost
    gateway.setSimulatedStatus(providerReference, 'SUCCEEDED');

    const reconcileRes = await request(app)
      .post('/api/admin/payments/reconcile')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(reconcileRes.status).toBe(200);
    expect(reconcileRes.body.payments.confirmedCount).toBe(1);

    const dbBooking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect(dbBooking.status).toBe('CONFIRMED');

    // Now test refund reconciliation when refund webhook is lost
    await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);

    const refundRes = await request(app)
      .post(`/api/bookings/${bookingId}/refunds`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'ref-rec-1')
      .send({ reason: 'Cancelled before event' });

    const refundRef = refundRes.body.refund.providerRefundReference as string;
    gateway.setSimulatedRefundStatus(refundRef, 'SUCCEEDED');

    const reconcile2 = await request(app)
      .post('/api/admin/payments/reconcile')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(reconcile2.status).toBe(200);
    expect(reconcile2.body.refunds.succeededCount).toBe(1);

    const dbRefund = await prisma.refund.findUniqueOrThrow({
      where: { id: refundRes.body.refund.id },
    });
    expect(dbRefund.refundStatus).toBe('SUCCEEDED');
  });
});
