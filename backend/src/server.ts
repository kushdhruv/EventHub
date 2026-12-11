import 'dotenv/config';
import { createConfiguredApp } from './app';
import { parseEnv } from './config/env';
import { createPrismaClient } from './database/prisma';
import { SystemClock } from './shared/clock/clock';
import { createLogger } from './shared/logging/logger';

async function bootstrap(): Promise<void> {
  const env = parseEnv(process.env);
  const logger = createLogger(env.LOG_LEVEL);
  const clock = new SystemClock();
  const prisma = createPrismaClient(env.DATABASE_URL);

  const app = createConfiguredApp({
    prisma,
    env,
    clock,
    logger,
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
