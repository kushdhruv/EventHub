import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env';

describe('parseEnv', () => {
  const validEnv = {
    NODE_ENV: 'test',
    PORT: '4000',
    DATABASE_URL: 'postgresql://eventhub:eventhub@localhost:5432/eventhub',
    JWT_SECRET: 'super-secret-jwt-key-at-least-32-chars',
    JWT_EXPIRES_IN: '1h',
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'info',
  };

  it('parses valid environment variables with typed defaults', () => {
    const config = parseEnv({
      DATABASE_URL: validEnv.DATABASE_URL,
      JWT_SECRET: validEnv.JWT_SECRET,
    });

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(4000);
    expect(config.JWT_EXPIRES_IN).toBe('1h');
    expect(config.CORS_ORIGIN).toBe('http://localhost:5173');
    expect(config.LOG_LEVEL).toBe('info');
  });

  it('rejects missing DATABASE_URL', () => {
    expect(() =>
      parseEnv({
        JWT_SECRET: validEnv.JWT_SECRET,
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects short JWT_SECRET', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: validEnv.DATABASE_URL,
        JWT_SECRET: 'short',
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('rejects invalid PORT', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        PORT: 'not-a-port',
      }),
    ).toThrow(/PORT/);
  });
});
