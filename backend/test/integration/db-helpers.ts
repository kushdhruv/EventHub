import type { PrismaClient } from '@prisma/client';
import type { EnvConfig } from '../../src/config/env';
import { createPrismaClient } from '../../src/database/prisma';

export function getTestDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL ??
    'postgresql://eventhub:eventhub_password@localhost:5433/eventhub_test?schema=public'
  );
}

export function getTestEnv(): EnvConfig {
  return {
    NODE_ENV: 'test',
    PORT: 4000,
    DATABASE_URL: getTestDatabaseUrl(),
    JWT_SECRET:
      process.env.JWT_SECRET ?? 'integration-test-jwt-secret-at-least-32-chars',
    JWT_EXPIRES_IN: '1h',
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    RESERVATION_TTL_SECONDS: 900,
    PAYMENT_WEBHOOK_SECRET: 'integration-test-webhook-secret',
    QR_SIGNING_SECRET: 'integration-test-qr-signing-secret',
    ENABLE_BACKGROUND_WORKER: false,
    WORKER_POLL_INTERVAL_MS: 5000,
    AUTH_RATE_LIMIT_MAX: 10_000,
    AUTH_RATE_LIMIT_WINDOW_MS: 60_000,
    WEBHOOK_RATE_LIMIT_MAX: 10_000,
  };
}

export function createTestPrisma(): PrismaClient {
  return createPrismaClient(getTestDatabaseUrl());
}

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE notifications, outbox_events, tickets, refunds, webhook_events, payments, idempotency_records, bookings, events, users RESTART IDENTITY CASCADE',
  );
}
