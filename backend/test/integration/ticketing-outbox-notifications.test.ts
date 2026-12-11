import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { InMemoryNotificationAdapter } from '../../src/modules/notifications/notification-provider';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import { PrismaNotificationsRepository } from '../../src/modules/notifications/notifications.repository';
import { SimulatedGatewayAdapter } from '../../src/modules/payments/simulated-gateway.adapter';
import { PrismaOutboxRepository } from '../../src/shared/events/outbox.repository';
import { OutboxWorkerService } from '../../src/shared/events/outbox-worker.service';
import { AuthorizationService } from '../../src/shared/authorization/policy';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('Stage 3 M11: Digital Ticketing, QR Verification, Transactional Outbox, and Notifications (PostgreSQL)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let eventBus: InMemoryDomainEventBus;
  let gateway: SimulatedGatewayAdapter;
  let notificationAdapter: InMemoryNotificationAdapter;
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
    notificationAdapter = new InMemoryNotificationAdapter();
    await resetDatabase(prisma);

    const app = buildApp();
    const hasher = new BcryptPasswordHasher(4);
    await prisma.user.create({
      data: {
        name: 'Gate Admin',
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
        name: 'Ticket Holder',
        email: 'holder@eventhub.test',
        password: 'Password123!',
      })
    ).body.token;

    otherUserToken = (
      await request(app).post('/api/auth/register').send({
        name: 'Other User',
        email: 'other@eventhub.test',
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
      notificationProvider: notificationAdapter,
    });
  }

  async function createEvent(code = 'TKT-EV-1', seats = 20) {
    const app = buildApp();
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: `Event ${code}`,
        venue: 'Bengaluru Arena',
        category: 'Music',
        startsAt: '2026-12-28T18:00:00.000Z',
        priceMinor: 50000,
        seatsAvailable: seats,
      });
    return res.body.event as { id: string };
  }

  it('issues N individual tickets with unique codes and QR tokens on confirmed booking and blocks double-redemption concurrently', async () => {
    const app = buildApp();
    const event = await createEvent('QR-CONCERT', 10);

    // Book 3 tickets -> must issue 3 distinct Ticket rows + OutboxEvent in same TX
    const bookRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 3 });

    expect(bookRes.status).toBe(201);
    const bookingId = bookRes.body.booking.id as string;

    // Non-owner cannot list tickets
    const forbiddenList = await request(app)
      .get(`/api/bookings/${bookingId}/tickets`)
      .set('Authorization', `Bearer ${otherUserToken}`);
    expect(forbiddenList.status).toBe(403);

    // Owner lists 3 individual tickets
    const listRes = await request(app)
      .get(`/api/bookings/${bookingId}/tickets`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(3);

    const codes = new Set(
      listRes.body.items.map((t: { uniqueTicketCode: string }) => t.uniqueTicketCode),
    );
    expect(codes.size).toBe(3);
    expect(
      listRes.body.items.every(
        (t: { ticketStatus: string; qrPayloadToken: string }) =>
          t.ticketStatus === 'ISSUED' && t.qrPayloadToken.length > 20,
      ),
    ).toBe(true);

    const firstQr = listRes.body.items[0].qrPayloadToken as string;

    // Non-admin cannot verify tickets at gate
    const userVerify = await request(app)
      .post('/api/tickets/verify')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ qrPayloadToken: firstQr });
    expect(userVerify.status).toBe(403);

    // Tampered QR rejected
    const tamperedVerify = await request(app)
      .post('/api/tickets/verify')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ qrPayloadToken: `${firstQr}tampered` });
    expect(tamperedVerify.status).toBe(401);

    // 10 concurrent gate scans of the same QR code -> exactly 1 succeeds (USED), 9 fail (409)
    const scans = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post('/api/tickets/verify')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ qrPayloadToken: firstQr }),
      ),
    );
    expect(scans.filter((s) => s.status === 200)).toHaveLength(1);
    expect(scans.filter((s) => s.status === 409)).toHaveLength(9);

    const redeemed = scans.find((s) => s.status === 200)!;
    expect(redeemed.body.ticket.ticketStatus).toBe('USED');
    expect(redeemed.body.ticket.usedAt).toBe('2026-12-20T10:00:00.000Z');
  });

  it('issues tickets upon Stage 2 webhook payment confirmation and invalidates ISSUED tickets when booking is cancelled', async () => {
    const app = buildApp();
    const event = await createEvent('TKT-STAGE2', 10);

    const reserveRes = await request(app)
      .post('/api/bookings/reserve')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 2 });
    const bookingId = reserveRes.body.booking.id as string;

    // Before payment confirmation, zero tickets issued
    const preTickets = await request(app)
      .get(`/api/bookings/${bookingId}/tickets`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(preTickets.body.items).toHaveLength(0);

    const payRes = await request(app)
      .post(`/api/bookings/${bookingId}/payments`)
      .set('Authorization', `Bearer ${userToken}`)
      .set('Idempotency-Key', 'tkt-pay-1');

    const whBody = JSON.stringify({
      eventId: 'wh-tkt-confirm',
      eventType: 'payment.succeeded',
      providerReference: payRes.body.payment.providerReference,
    });
    await request(app)
      .post('/api/webhooks/payments/SIMULATED_GATEWAY')
      .set('x-webhook-signature', gateway.signWebhookPayload(whBody))
      .set('Content-Type', 'application/json')
      .send(whBody);

    // 2 tickets issued after payment confirmation
    const postTickets = await request(app)
      .get(`/api/bookings/${bookingId}/tickets`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(postTickets.body.items).toHaveLength(2);
    const qrToken = postTickets.body.items[0].qrPayloadToken as string;

    // Cancel booking -> tickets become CANCELLED and cannot be redeemed at gate
    await request(app)
      .post(`/api/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${userToken}`);

    const afterCancelTickets = await request(app)
      .get(`/api/bookings/${bookingId}/tickets`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(
      afterCancelTickets.body.items.every(
        (t: { ticketStatus: string }) => t.ticketStatus === 'CANCELLED',
      ),
    ).toBe(true);

    const scanCancelled = await request(app)
      .post('/api/tickets/verify')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ qrPayloadToken: qrToken });
    expect(scanCancelled.status).toBe(409);
    expect(scanCancelled.body.error.code).toBe('TICKET_CANCELLED');
  });

  it('delivers deduplicated notifications via transactional outbox with retry on provider failure without rolling back bookings', async () => {
    const app = buildApp();
    const event = await createEvent('OUTBOX-NOTIF', 10);

    // Provider fails on first delivery attempt -> booking MUST still succeed!
    notificationAdapter.setFailNextSend(true);

    const bookRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 2 });
    expect(bookRes.status).toBe(201);

    // Outbox has pending booking.confirmed event
    const outboxRepo = new PrismaOutboxRepository(prisma);
    const notificationsService = new NotificationsService(
      new PrismaNotificationsRepository(prisma),
      notificationAdapter,
      new AuthorizationService(),
      clock,
    );
    const worker = new OutboxWorkerService(outboxRepo, clock, {
      'booking.confirmed': (evt) => notificationsService.handleOutboxEvent(evt),
      'booking.cancelled': (evt) => notificationsService.handleOutboxEvent(evt),
    });

    // Attempt 1: provider throws -> outbox event marked FAILED for retry, booking remains CONFIRMED!
    const run1 = await worker.processPendingOutbox();
    expect(run1.failedCount).toBe(1);
    expect(run1.publishedCount).toBe(0);
    expect(
      (await prisma.booking.findUniqueOrThrow({ where: { id: bookRes.body.booking.id } }))
        .status,
    ).toBe('CONFIRMED');

    // Advance clock past backoff window & retry -> succeeds and delivers exactly 1 email!
    clock.advanceMs(60_000);
    const run2 = await worker.processPendingOutbox();
    expect(run2.publishedCount).toBe(1);
    expect(notificationAdapter.sentMessages).toHaveLength(1);
    expect(notificationAdapter.sentMessages[0]!.recipient).toBe('holder@eventhub.test');

    // User can read their notification history
    const notifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${userToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.items).toHaveLength(1);
    expect(notifRes.body.items[0].status).toBe('SENT');
  });
});
