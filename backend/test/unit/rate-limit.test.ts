import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createRateLimiter } from '../../src/middleware/rate-limit';
import { FixedClock } from '../../src/shared/clock/clock';

describe('RateLimiter middleware', () => {
  it('allows requests up to limit, blocks excess with 429, and resets after Clock window', async () => {
    const clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    const app = express();
    app.use(
      createRateLimiter({
        clock,
        windowMs: 60_000,
        maxRequests: 2,
      }),
    );
    app.get('/ping', (_req, res) => res.status(200).json({ ok: true }));

    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(200);

    const blocked = await request(app).get('/ping');
    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBe('60');
    expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');

    clock.advanceMs(60_000);
    expect((await request(app).get('/ping')).status).toBe(200);
  });
});
