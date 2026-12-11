import { execSync } from 'node:child_process';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const DEFAULT_TEST_DB_URL =
  'postgresql://eventhub:eventhub_password@localhost:5433/eventhub_test?schema=public';

export async function setup(): Promise<void> {
  const testDbUrl = process.env.DATABASE_URL ?? DEFAULT_TEST_DB_URL;
  process.env.DATABASE_URL = testDbUrl;

  const parsed = new URL(testDbUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  const adminUrl = new URL(testDbUrl);
  adminUrl.pathname = '/postgres';

  const adminPrisma = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });

  try {
    await adminPrisma.$connect();
    const existing = await adminPrisma.$queryRaw<Array<{ datname: string }>>`
      SELECT datname FROM pg_database WHERE datname = ${dbName}
    `;
    if (existing.length === 0) {
      await adminPrisma.$executeRawUnsafe(
        `CREATE DATABASE "${dbName.replace(/"/g, '')}"`,
      );
    }
    execSync('npx prisma migrate deploy', {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: testDbUrl },
      stdio: 'pipe',
    });
  } catch (err) {
    console.warn(
      'Skipping automatic test DB setup (PostgreSQL unreachable):',
      err instanceof Error ? err.message : err,
    );
  } finally {
    await adminPrisma.$disconnect().catch(() => undefined);
  }
}
