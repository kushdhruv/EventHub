import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { FixedClock } from '../../src/shared/clock/clock';
import { createLogger } from '../../src/shared/logging/logger';

describe('Health endpoint and request tracing', () => {
  it('GET /health returns 200 with timestamp from Clock and sets x-request-id', async () => {
    const clock = new FixedClock(new Date('2026-12-20T12:00:00.000Z'));
    const app = createApp({
      clock,
      logger: createLogger('silent'),
      checkDatabase: async () => true,
      corsOrigin: 'http://localhost:5173',
    });

    const response = await request(app).get('/health').set('x-request-id', 'trace-abc');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBe('trace-abc');
    expect(response.body).toEqual({
      status: 'ok',
      database: 'up',
      timestamp: '2026-12-20T12:00:00.000Z',
    });
  });

  it('GET /health returns 503 when database readiness check fails', async () => {
    const clock = new FixedClock(new Date('2026-12-20T12:00:00.000Z'));
    const app = createApp({
      clock,
      logger: createLogger('silent'),
      checkDatabase: async () => false,
      corsOrigin: 'http://localhost:5173',
    });

    const response = await request(app).get('/health');

    expect(response.status).toBe(503);
    expect(response.headers['x-request-id']).toBeDefined();
    expect(response.body).toEqual({
      status: 'degraded',
      database: 'down',
      timestamp: '2026-12-20T12:00:00.000Z',
    });
  });
});
