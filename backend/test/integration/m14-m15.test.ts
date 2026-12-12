import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createConfiguredApp } from '../../src/app';
import { BcryptPasswordHasher } from '../../src/modules/identity/password-hasher';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { createLogger } from '../../src/shared/logging/logger';
import { createTestPrisma, getTestEnv, resetDatabase } from './db-helpers';

describe('M14 & M15: Multi-Currency, Global External Identity, Analytics & Recommendations (PostgreSQL)', () => {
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
        name: 'Platform Admin',
        email: 'admin-m14@eventhub.test',
        passwordHash: await hasher.hash('AdminPass123!'),
        role: 'ADMIN',
      },
    });

    adminToken = (
      await request(app).post('/api/auth/login').send({
        email: 'admin-m14@eventhub.test',
        password: 'AdminPass123!',
      })
    ).body.token;

    userToken = (
      await request(app).post('/api/auth/register').send({
        name: 'Global User',
        email: 'global@eventhub.test',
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
      eventBus: new InMemoryDomainEventBus(),
    });
  }

  it('supports multi-currency display conversion while preserving event settlement currency and user preference (M14)', async () => {
    const app = buildApp();

    const curRes = await request(app).get('/api/currencies');
    expect(curRes.status).toBe(200);
    expect(curRes.body.currencies.map((c: { code: string }) => c.code)).toEqual(
      expect.arrayContaining(['INR', 'USD', 'EUR', 'GBP', 'JPY']),
    );

    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'USD-SUMMIT',
        name: 'Global AI Summit',
        venue: 'Bengaluru Hall',
        category: 'Technology',
        startsAt: '2026-12-28T10:00:00.000Z',
        priceMinor: 850000, // ₹8,500.00 INR
        currencyCode: 'INR',
        seatsAvailable: 50,
      });

    // Update user currency preference -> USD
    const prefRes = await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ preferredCurrency: 'USD' });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.user.preferredCurrency).toBe('USD');

    // Search with displayCurrency=USD -> returns converted displayPriceMinor alongside canonical INR priceMinor
    const searchRes = await request(app)
      .get('/api/events?displayCurrency=USD')
      .set('Authorization', `Bearer ${userToken}`);
    expect(searchRes.status).toBe(200);
    const ev = searchRes.body.items[0];
    expect(ev.currencyCode).toBe('INR');
    expect(ev.priceMinor).toBe(850000);
    expect(ev.displayCurrencyCode).toBe('USD');
    expect(ev.displayPriceMinor).toBeGreaterThan(0);
    expect(ev.displayPriceMinor).toBeLessThan(850000);
  });

  it('authenticates external identities by immutable provider subject, prevents accidental email merge, and supports link/unlink (M14)', async () => {
    const app = buildApp();

    // 1. Fresh external login creates user and maps immutable (GOOGLE, google-sub-101)
    const tokenRes = await request(app)
      .post('/api/auth/external/demo-token')
      .send({
        provider: 'GOOGLE',
        providerSubject: 'google-sub-101',
        email: 'oauth-new@eventhub.test',
        name: 'OAuth Explorer',
      });
    expect(tokenRes.status).toBe(200);

    const extLogin1 = await request(app)
      .post('/api/auth/external')
      .send({ provider: 'GOOGLE', idToken: tokenRes.body.idToken });
    expect(extLogin1.status).toBe(200);
    expect(extLogin1.body.user.email).toBe('oauth-new@eventhub.test');
    const oauthUserToken = extLogin1.body.token as string;

    // 2. Same providerSubject logs in even if email changed on provider (immutable sub, not mutable email!)
    const changedEmailToken = (
      await request(app).post('/api/auth/external/demo-token').send({
        provider: 'GOOGLE',
        providerSubject: 'google-sub-101',
        email: 'renamed-on-google@eventhub.test',
        name: 'OAuth Explorer',
      })
    ).body.idToken;
    const extLogin2 = await request(app)
      .post('/api/auth/external')
      .send({ provider: 'GOOGLE', idToken: changedEmailToken });
    expect(extLogin2.status).toBe(200);
    expect(extLogin2.body.user.id).toBe(extLogin1.body.user.id);

    // 3. Cannot silently link external provider to an existing password account matching mutable email -> 409 ACCOUNT_LINK_REQUIRED
    const collisionToken = (
      await request(app).post('/api/auth/external/demo-token').send({
        provider: 'GITHUB',
        providerSubject: 'gh-sub-999',
        email: 'global@eventhub.test',
        name: 'Hijack Attempt',
      })
    ).body.idToken;
    const collisionRes = await request(app)
      .post('/api/auth/external')
      .send({ provider: 'GITHUB', idToken: collisionToken });
    expect(collisionRes.status).toBe(409);
    expect(collisionRes.body.error.code).toBe('ACCOUNT_LINK_REQUIRED');

    // 4. Authenticated owner explicitly links GITHUB to their account
    const linkRes = await request(app)
      .post('/api/auth/external/link')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ provider: 'GITHUB', idToken: collisionToken });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.identities).toHaveLength(1);
    expect(linkRes.body.identities[0].provider).toBe('GITHUB');

    // Password-less user cannot unlink their last remaining sign-in provider (409 LAST_AUTH_METHOD)
    const cannotUnlinkLast = await request(app)
      .delete('/api/auth/external/GOOGLE')
      .set('Authorization', `Bearer ${oauthUserToken}`);
    expect(cannotUnlinkLast.status).toBe(409);

    // Password user CAN unlink GITHUB cleanly
    const unlinkOk = await request(app)
      .delete('/api/auth/external/GITHUB')
      .set('Authorization', `Bearer ${userToken}`);
    expect(unlinkOk.status).toBe(204);
  });

  it('tracks views/conversions/category demand and serves personalized recommendations without affecting booking safety (M15)', async () => {
    const app = buildApp();

    const jazz = (
      await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: 'REC-JAZZ-1',
          name: 'Indie Jazz Showcase',
          venue: 'Mumbai Stage',
          category: 'Music',
          startsAt: '2026-12-28T19:00:00.000Z',
          priceMinor: 99900,
          seatsAvailable: 20,
        })
    ).body.event;

    const music2 = (
      await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: 'REC-MUSIC-2',
          name: 'Acoustic Midnight Session',
          venue: 'Delhi Lawn',
          category: 'Music',
          startsAt: '2026-12-29T19:00:00.000Z',
          priceMinor: 89900,
          seatsAvailable: 15,
        })
    ).body.event;

    await request(app)
      .post('/api/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'REC-TECH-1',
        name: 'Distributed DB Conf',
        venue: 'Bengaluru Centre',
        category: 'Technology',
        startsAt: '2026-12-30T10:00:00.000Z',
        priceMinor: 149900,
        seatsAvailable: 100,
      });

    // Track impression + view, then book a Music event
    await request(app)
      .post('/api/analytics/track')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventType: 'EVENT_VIEW', eventId: jazz.id, category: 'Music' });

    const bkRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ eventId: jazz.id, tickets: 2 });
    expect(bkRes.status).toBe(201);

    // Recommendations must surface Acoustic Midnight Session (Music) with reason and skip already-booked REC-JAZZ-1
    const recRes = await request(app)
      .get('/api/events/recommendations')
      .set('Authorization', `Bearer ${userToken}`);
    expect(recRes.status).toBe(200);
    expect(recRes.body.items.length).toBeGreaterThanOrEqual(1);
    expect(recRes.body.items[0].event.id).toBe(music2.id);
    expect(recRes.body.items[0].reason).toMatch(/music/i);

    // Admin analytics summary rejects USER (403) and returns metrics for ADMIN (200)
    const forbiddenSummary = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${userToken}`);
    expect(forbiddenSummary.status).toBe(403);

    const summaryRes = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.totals.views).toBeGreaterThanOrEqual(1);
    expect(summaryRes.body.totals.bookingsConfirmed).toBeGreaterThanOrEqual(1);
    expect(summaryRes.body.categoryBreakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'Music', ticketsSold: 2 }),
      ]),
    );
  });
});
