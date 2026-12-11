import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandlerMiddleware } from './middleware/error-handler';
import { requestIdMiddleware } from './middleware/request-id';
import { createHealthHandler } from './observability/health';
import type { Clock } from './shared/clock/clock';
import { NotFoundError } from './shared/errors/app-error';
import type { AppLogger } from './shared/logging/logger';

export interface AppDependencies {
  clock: Clock;
  logger: AppLogger;
  checkDatabase: () => Promise<boolean>;
  corsOrigin: string;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: deps.corsOrigin,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestIdMiddleware(deps.logger));

  app.get('/health', createHealthHandler(deps.clock, deps.checkDatabase));

  app.use((_req, _res, next) => {
    next(new NotFoundError('Route not found'));
  });

  app.use(errorHandlerMiddleware);

  return app;
}
