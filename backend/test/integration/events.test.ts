import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { FixedClock } from '../../src/shared/clock/clock';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('Events API (PostgreSQL integration)', () => {
  const prisma = createTestPrisma();
  const env = getTestEnv();
  let clock: FixedClock;
  let adminToken: string;
  let userToken: string;
  let adminId: string;

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    await resetDatabase(prisma);

    const app = buildApp();
    const hasher = new BcryptPasswordHasher(4);
    const admin = await prisma.user.create({
      data: {
        name: 'Admin User',
        email: 'admin@eventhub.test',
        passwordHash: await hasher.hash('AdminPass123!'),
        role: 'ADMIN',
      },
    });
    adminId = admin.id;

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@eventhub.test',
      password: 'AdminPass123!',
    });
    adminToken = adminLogin.body.token;

    const userReg = await request(app).post('/api/auth/register').send({
      name: 'Normal Attendee',
      email: 'attendee@eventhub.test',
      password: 'UserPass123!',
    });
    userToken = userReg.body.token;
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

  it('enforces ADMIN authorization for event creation, update, inventory addition, and deletion', async () => {
    const app = buildApp();

    const userCreate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        code: 'EV-USER',
        name: 'Unauthorized Event',
        venue: 'Delhi',
        category: 'Music',
        startsAt: '2026-12-25T18:00:00.000Z',
        priceMinor: 50000,
        seatsAvailable: 10,
      });

    expect(userCreate.status).toBe(403);

    const adminCreate = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'CONF-2026',
        name: 'Clean Code Summit',
        venue: 'Bengaluru',
        category: 'Technology',
        startsAt: '2026-12-25T09:00:00.000Z',
        priceMinor: 150000,
        seatsAvailable: 100,
      });

    expect(adminCreate.status).toBe(201);
    expect(adminCreate.body.event.createdByUserId).toBe(adminId);
    expect(adminCreate.body.event.currencyCode).toBe('INR');

    const eventId = adminCreate.body.event.id;

    // Duplicate event code rejected
    const dupRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'CONF-2026',
        name: 'Duplicate Code',
        venue: 'Mumbai',
        category: 'Technology',
        startsAt: '2026-12-26T09:00:00.000Z',
        priceMinor: 100000,
        seatsAvailable: 50,
      });

    expect(dupRes.status).toBe(409);

    // General update endpoint must not allow modifying seatsAvailable
    const illegalInvUpdate = await request(app)
      .patch(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Updated Name',
        seatsAvailable: 500,
      });

    expect(illegalInvUpdate.status).toBe(400);

    // Valid metadata update
    const validUpdate = await request(app)
      .patch(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        venue: 'Hyderabad',
        priceMinor: 175000,
      });

    expect(validUpdate.status).toBe(200);
    expect(validUpdate.body.event.venue).toBe('Hyderabad');
    expect(validUpdate.body.event.seatsAvailable).toBe(100);

    // Dedicated inventory addition endpoint
    const addInvRes = await request(app)
      .post(`/api/events/${eventId}/inventory`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ additionalSeats: 25 });

    expect(addInvRes.status).toBe(200);
    expect(addInvRes.body.event.seatsAvailable).toBe(125);

    // Eligible deletion succeeds when no bookings exist
    const delRes = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(delRes.status).toBe(204);
  });

  it('prevents deleting an event with existing bookings in PostgreSQL', async () => {
    const app = buildApp();

    const createRes = await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'KEEP-HISTORY',
        name: 'History Event',
        venue: 'Chennai',
        category: 'Workshop',
        startsAt: '2026-12-28T10:00:00.000Z',
        priceMinor: 50000,
        seatsAvailable: 20,
      });

    const eventId = createRes.body.event.id;
    const attendee = await prisma.user.findUniqueOrThrow({
      where: { email: 'attendee@eventhub.test' },
    });

    await prisma.booking.create({
      data: {
        userId: attendee.id,
        eventId,
        tickets: 2,
        unitPriceMinor: 50000,
        totalPriceMinor: 100000,
        currencyCode: 'INR',
        status: 'CONFIRMED',
      },
    });

    const delRes = await request(app)
      .delete(`/api/events/${eventId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(delRes.status).toBe(409);
    expect(delRes.body.error.code).toBe('EVENT_HAS_BOOKINGS');
  });

  it('lists authenticated upcoming events with combinable search, filters, sorting, and pagination', async () => {
    const app = buildApp();

    // Unauthenticated access rejected
    const unauthRes = await request(app).get('/api/events');
    expect(unauthRes.status).toBe(401);

    // Seed 1 past event and 3 upcoming events directly in DB
    await prisma.event.createMany({
      data: [
        {
          code: 'PAST-01',
          name: 'Past Tech Meetup',
          venue: 'Bengaluru',
          category: 'Technology',
          startsAt: new Date('2026-12-19T10:00:00.000Z'),
          priceMinor: 20000,
          currencyCode: 'INR',
          seatsAvailable: 10,
          createdByUserId: adminId,
        },
        {
          code: 'UP-01',
          name: 'Bengaluru Jazz Festival',
          venue: 'Palace Grounds, Bengaluru',
          category: 'Music',
          startsAt: new Date('2026-12-22T18:00:00.000Z'),
          priceMinor: 120000,
          currencyCode: 'INR',
          seatsAvailable: 50,
          createdByUserId: adminId,
        },
        {
          code: 'UP-02',
          name: 'Bengaluru Node Workshop',
          venue: 'Indiranagar, Bengaluru',
          category: 'Technology',
          startsAt: new Date('2026-12-24T10:00:00.000Z'),
          priceMinor: 50000,
          currencyCode: 'INR',
          seatsAvailable: 30,
          createdByUserId: adminId,
        },
        {
          code: 'UP-03',
          name: 'Mumbai Design Con',
          venue: 'BKC, Mumbai',
          category: 'Technology',
          startsAt: new Date('2026-12-29T10:00:00.000Z'),
          priceMinor: 80000,
          currencyCode: 'INR',
          seatsAvailable: 40,
          createdByUserId: adminId,
        },
      ],
    });

    // Default listing returns only upcoming events sorted by startsAt asc
    const listRes = await request(app)
      .get('/api/events')
      .set('Authorization', `Bearer ${userToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(3);
    expect(listRes.body.items.map((e: { code: string }) => e.code)).toEqual([
      'UP-01',
      'UP-02',
      'UP-03',
    ]);

    // Combinable filter: category=Technology + venue=Bengaluru + price range
    const filteredRes = await request(app)
      .get('/api/events')
      .query({
        category: 'Technology',
        venue: 'Bengaluru',
        minPriceMinor: 40000,
        maxPriceMinor: 60000,
      })
      .set('Authorization', `Bearer ${userToken}`);

    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.items).toHaveLength(1);
    expect(filteredRes.body.items[0].code).toBe('UP-02');

    // Pagination + sortBy priceMinor desc
    const pagedRes = await request(app)
      .get('/api/events')
      .query({
        sortBy: 'priceMinor',
        sortOrder: 'desc',
        page: 1,
        limit: 2,
      })
      .set('Authorization', `Bearer ${userToken}`);

    expect(pagedRes.status).toBe(200);
    expect(pagedRes.body.items.map((e: { code: string }) => e.code)).toEqual([
      'UP-01',
      'UP-03',
    ]);
    expect(pagedRes.body.pagination).toEqual({
      page: 1,
      limit: 2,
      totalItems: 3,
      totalPages: 2,
    });
  });
});
