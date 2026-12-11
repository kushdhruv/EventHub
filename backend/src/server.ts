import 'dotenv/config';
import { createApp } from './app';
import { parseEnv } from './config/env';
import { checkDatabaseHealth, createPrismaClient } from './database/prisma';
import { SystemClock } from './shared/clock/clock';
import { createLogger } from './shared/logging/logger';

async function bootstrap(): Promise<void> {
  const env = parseEnv(process.env);
  const logger = createLogger(env.LOG_LEVEL);
  const clock = new SystemClock();
  const prisma = createPrismaClient(env.DATABASE_URL);

  const app = createApp({
    clock,
    logger,
    checkDatabase: () => checkDatabaseHealth(prisma),
    corsOrigin: env.CORS_ORIGIN,
  });

  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'EventHub backend listening');
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Shutting down EventHub backend');
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void bootstrap();
