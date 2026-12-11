import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BookingLifecycle } from '../../src/modules/bookings/booking-lifecycle';
import type { PrismaBookingsRepository } from '../../src/modules/bookings/bookings.repository';
import { BookingsService } from '../../src/modules/bookings/bookings.service';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { GeneralAdmissionInventoryService } from '../../src/modules/inventory/inventory.service';
import { AuthorizationService } from '../../src/shared/authorization/policy';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('Bookings API (PostgreSQL integration)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let adminToken: string;
  let userToken: string;
  let userId: string;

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

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@eventhub.test',
      password: 'AdminPass123!',
    });
    adminToken = adminLogin.body.token;

    const userReg = await request(app).post('/api/auth/register').send({
      name: 'Ticket Buyer',
      email: 'buyer@eventhub.test',
      password: 'UserPass123!',
    });
    userToken = userReg.body.token;
    userId = userReg.body.user.id;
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

  async function createUpcomingEvent(overrides?: {
    code?: string;
    startsAt?: string;
    priceMinor?: number;
    seatsAvailable?: number;
  }) {
    const app = buildApp();
    const res = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: overrides?.code ?? 'EV-BOOK-01',
        name: 'Architectural Summit',
        venue: 'Bengaluru',
        category: 'Technology',
        startsAt: overrides?.startsAt ?? '2026-12-25T10:00:00.000Z',
        priceMinor: overrides?.priceMinor ?? 50000,
        seatsAvailable: overrides?.seatsAvailable ?? 10,
      });
    return res.body.event as { id: string; seatsAvailable: number };
  }

  it('creates confirmed booking atomically and preserves historical price after event price update', async () => {
    const app = buildApp();
    const event = await createUpcomingEvent({ priceMinor: 50000, seatsAvailable: 10 });

    const bookRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 3 });

    expect(bookRes.status).toBe(201);
    expect(bookRes.body.booking.tickets).toBe(3);
    expect(bookRes.body.booking.unitPriceMinor).toBe(50000);
    expect(bookRes.body.booking.totalPriceMinor).toBe(150000);
    expect(bookRes.body.booking.currencyCode).toBe('INR');
    expect(bookRes.body.booking.status).toBe('CONFIRMED');

    // Verify seatsAvailable decremented in PostgreSQL
    const dbEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(dbEvent.seatsAvailable).toBe(7);

    // Admin updates event price afterwards; booking historical price must remain unchanged
    await request(app)
      .patch(`/api/events/${event.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ priceMinor: 90000 });

    const dbBooking = await prisma.booking.findUniqueOrThrow({
      where: { id: bookRes.body.booking.id },
    });
    expect(dbBooking.unitPriceMinor).toBe(50000);
    expect(dbBooking.totalPriceMinor).toBe(150000);
  });

  it('rejects invalid ticket counts, past event bookings, and insufficient inventory without modifying seats', async () => {
    const app = buildApp();
    const event = await createUpcomingEvent({ seatsAvailable: 2 });

    // Invalid ticket counts
    for (const badTickets of [0, -1, 1.5]) {
      const badRes = await request(app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ eventId: event.id, tickets: badTickets });
      expect(badRes.status).toBe(400);
    }

    // Insufficient inventory
    const overRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 3 });
    expect(overRes.status).toBe(409);
    expect(overRes.body.error.code).toBe('INSUFFICIENT_INVENTORY');

    // Past event booking rejected via Clock
    const pastEvent = await createUpcomingEvent({
      code: 'EV-PAST-01',
      startsAt: '2026-12-20T09:59:00.000Z',
      seatsAvailable: 5,
    });
    const pastRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: pastEvent.id, tickets: 1 });
    expect(pastRes.status).toBe(422);
    expect(pastRes.body.error.code).toBe('EVENT_ALREADY_STARTED');

    // Verify neither event had seats modified
    const dbEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    const dbPast = await prisma.event.findUniqueOrThrow({ where: { id: pastEvent.id } });
    expect(dbEvent.seatsAvailable).toBe(2);
    expect(dbPast.seatsAvailable).toBe(5);
  });

  it('rolls back inventory decrement if booking persistence fails inside transaction', async () => {
    const event = await createUpcomingEvent({ seatsAvailable: 5 });

    const failingRepo = {
      create: async () => {
        throw new Error('Simulated DB write failure after inventory decrement');
      },
    } as unknown as PrismaBookingsRepository;

    const service = new BookingsService(
      failingRepo,
      new GeneralAdmissionInventoryService(prisma),
      new BookingLifecycle(),
      new AuthorizationService(),
      clock,
      new InMemoryDomainEventBus(),
      (fn) => prisma.$transaction((tx) => fn(tx)),
    );

    await expect(
      service.createBooking(
        { userId, role: 'USER' },
        { eventId: event.id, tickets: 2 },
      ),
    ).rejects.toThrow(/Simulated DB write failure/);

    const dbEvent = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(dbEvent.seatsAvailable).toBe(5);
  });
});
