import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredRuntime } from '../../src/app';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { InMemoryNotificationAdapter } from '../../src/modules/notifications/notification-provider';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('M12 & Friendly References: Categories, Seat Selection, Waitlists & Short IDs (PostgreSQL)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let notificationAdapter: InMemoryNotificationAdapter;
  let adminToken: string;
  let user1Token: string;
  let user2Token: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    notificationAdapter = new InMemoryNotificationAdapter();
    await resetDatabase(prisma);

    const { app } = buildRuntime();
    const hasher = new BcryptPasswordHasher(4);
    await prisma.user.create({
      data: {
        name: 'M12 Admin',
        email: 'admin-m12@eventhub.test',
        passwordHash: await hasher.hash('AdminPass123!'),
        role: 'ADMIN',
      },
    });

    adminToken = (
      await request(app).post('/api/auth/login').send({
        email: 'admin-m12@eventhub.test',
        password: 'AdminPass123!',
      })
    ).body.token;

    user1Token = (
      await request(app).post('/api/auth/register').send({
        name: 'Tester One',
        email: 'tester1@eventhub.test',
        password: 'Password123!',
      })
    ).body.token;

    user2Token = (
      await request(app).post('/api/auth/register').send({
        name: 'Tester Two',
        email: 'tester2@eventhub.test',
        password: 'Password123!',
      })
    ).body.token;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  function buildRuntime() {
    return createConfiguredRuntime({
      prisma,
      env,
      clock,
      logger: createLogger('silent'),
      eventBus: new InMemoryDomainEventBus(),
      notificationProvider: notificationAdapter,
    });
  }

  async function createEvent(code: string, seats = 0) {
    const { app } = buildRuntime();
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code,
        name: `Event ${code}`,
        venue: 'Mumbai Opera House',
        category: 'Music',
        startsAt: '2026-12-29T18:00:00.000Z',
        priceMinor: 100000,
        seatsAvailable: seats,
      });
    expect(res.status).toBe(201);
    return res.body.event as { id: string; seatsAvailable: number };
  }

  it('uses short human-friendly booking references instead of raw UUIDs in bookings and notifications', async () => {
    const { app, worker } = buildRuntime();
    const event = await createEvent('SHORT-REF-01', 10);

    const bookRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ eventId: event.id, tickets: 1 });

    expect(bookRes.status).toBe(201);
    const booking = bookRes.body.booking as { id: string; referenceCode: string };
    expect(booking.referenceCode).toMatch(/^EH-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);

    await worker.runOnce();

    const notifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.items).toHaveLength(1);
    const bodyText = notifRes.body.items[0].body as string;
    expect(bodyText).toContain(`#${booking.referenceCode}`);
    expect(bodyText).not.toContain(booking.id);
  });

  it('supports ticket categories (price tiers) with atomic category inventory and historical snapshot', async () => {
    const { app } = buildRuntime();
    const event = await createEvent('TIER-CONCERT', 0);

    const vipRes = await request(app)
      .post(`/api/events/${event.id}/categories`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'VIP Lounge',
        description: 'Front-stage reserved seating',
        priceMinor: 250000,
        capacity: 5,
      });
    expect(vipRes.status).toBe(201);

    const gaRes = await request(app)
      .post(`/api/events/${event.id}/categories`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'General Admission',
        priceMinor: 99900,
        capacity: 10,
      });
    expect(gaRes.status).toBe(201);

    const optionsRes = await request(app)
      .get(`/api/events/${event.id}/options`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(optionsRes.status).toBe(200);
    expect(optionsRes.body.categories).toHaveLength(2);

    const vipId = vipRes.body.category.id as string;

    const bookVip = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ eventId: event.id, tickets: 2, categoryId: vipId });
    expect(bookVip.status).toBe(201);
    expect(bookVip.body.booking.unitPriceMinor).toBe(250000);
    expect(bookVip.body.booking.totalPriceMinor).toBe(500000);
    expect(bookVip.body.booking.categoryName).toBe('VIP Lounge');

    const afterOptions = await request(app)
      .get(`/api/events/${event.id}/options`)
      .set('Authorization', `Bearer ${user1Token}`);
    const vipAfter = afterOptions.body.categories.find(
      (c: { id: string }) => c.id === vipId,
    );
    expect(vipAfter.seatsAvailable).toBe(3);

    // Overselling VIP tier fails with 409 even though GA has 10 seats
    const overVip = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ eventId: event.id, tickets: 4, categoryId: vipId });
    expect(overVip.status).toBe(409);

    // Cancel restores VIP seats cleanly
    await request(app)
      .post(`/api/bookings/${bookVip.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${user1Token}`);

    const afterCancel = await request(app)
      .get(`/api/events/${event.id}/options`)
      .set('Authorization', `Bearer ${user1Token}`);
    const vipRestored = afterCancel.body.categories.find(
      (c: { id: string }) => c.id === vipId,
    );
    expect(vipRestored.seatsAvailable).toBe(5);
  });

  it('prevents concurrent double-booking of assigned seats and restores seats on cancellation', async () => {
    const { app } = buildRuntime();
    const event = await createEvent('SEAT-MAP-01', 0);

    const genRes = await request(app)
      .post(`/api/events/${event.id}/seats/generate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        section: 'Main Hall',
        rows: ['A', 'B'],
        seatsPerRow: 5,
      });
    expect(genRes.status).toBe(201);
    expect(genRes.body.seats).toHaveLength(10);

    const seatA1 = genRes.body.seats.find(
      (s: { seatCode: string }) => s.seatCode === 'A1',
    );
    const seatA2 = genRes.body.seats.find(
      (s: { seatCode: string }) => s.seatCode === 'A2',
    );
    const seatB1 = genRes.body.seats.find(
      (s: { seatCode: string }) => s.seatCode === 'B1',
    );

    // 20 concurrent attempts to claim the exact same seat B1 -> exactly 1 succeeds (201)
    const races = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        request(app)
          .post('/api/bookings')
          .set('Authorization', `Bearer ${i % 2 === 0 ? user1Token : user2Token}`)
          .send({ eventId: event.id, tickets: 1, seatIds: [seatB1.id] }),
      ),
    );
    expect(races.filter((r) => r.status === 201)).toHaveLength(1);
    expect(races.filter((r) => r.status === 409)).toHaveLength(19);

    // Multi-seat reservation + cancellation releases assigned seats back to AVAILABLE
    const pairBook = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        eventId: event.id,
        tickets: 2,
        seatIds: [seatA1.id, seatA2.id],
      });
    expect(pairBook.status).toBe(201);
    expect(pairBook.body.booking.seatLabels).toEqual(['A1', 'A2']);

    await request(app)
      .post(`/api/bookings/${pairBook.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${user1Token}`);

    const optionsAfterCancel = await request(app)
      .get(`/api/events/${event.id}/options`)
      .set('Authorization', `Bearer ${user2Token}`);
    const refreshedA1 = optionsAfterCancel.body.seats.find(
      (s: { id: string }) => s.id === seatA1.id,
    );
    expect(refreshedA1.status).toBe('AVAILABLE');
  });

  it('queues users on waitlist when sold out and promotes FIFO with a hold and notification on cancellation', async () => {
    const { app, worker } = buildRuntime();
    const event = await createEvent('WAITLIST-01', 2);

    // Joining waitlist while seats are still open must reject (409 SEATS_AVAILABLE)
    const earlyWait = await request(app)
      .post(`/api/events/${event.id}/waitlist`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ tickets: 2 });
    expect(earlyWait.status).toBe(409);

    // User 1 books all 2 seats -> event is now sold out
    const firstBook = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ eventId: event.id, tickets: 2 });
    expect(firstBook.status).toBe(201);

    // User 2 joins waitlist -> queued at position 1
    const joinRes = await request(app)
      .post(`/api/events/${event.id}/waitlist`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ tickets: 2 });
    expect(joinRes.status).toBe(201);
    expect(joinRes.body.entry.status).toBe('WAITING');
    expect(joinRes.body.position).toBe(1);

    // Duplicate active waitlist join rejected
    const dupJoin = await request(app)
      .post(`/api/events/${event.id}/waitlist`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ tickets: 1 });
    expect(dupJoin.status).toBe(409);

    // User 1 cancels -> automatically promotes User 2 with a RESERVED hold & waitlist.promoted email
    const cancelRes = await request(app)
      .post(`/api/bookings/${firstBook.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(cancelRes.status).toBe(200);

    await worker.runOnce();

    const waitRes = await request(app)
      .get('/api/waitlist')
      .set('Authorization', `Bearer ${user2Token}`);
    expect(waitRes.status).toBe(200);
    expect(waitRes.body.items).toHaveLength(1);
    expect(waitRes.body.items[0].status).toBe('PROMOTED');
    expect(waitRes.body.items[0].promotedBookingId).toBeTruthy();

    const user2Bookings = await request(app)
      .get('/api/bookings')
      .set('Authorization', `Bearer ${user2Token}`);
    expect(user2Bookings.body.items).toHaveLength(1);
    expect(user2Bookings.body.items[0].status).toBe('RESERVED');

    const user2Notifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${user2Token}`);
    expect(
      user2Notifs.body.items.some(
        (n: { eventType: string }) => n.eventType === 'waitlist.promoted',
      ),
    ).toBe(true);
  });
});
