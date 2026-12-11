import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import type { PrismaClient } from '@prisma/client';
import type { EnvConfig } from './config/env';
import { checkDatabaseHealth } from './database/prisma';
import { errorHandlerMiddleware } from './middleware/error-handler';
import { requestIdMiddleware } from './middleware/request-id';
import { createAuthMiddleware } from './modules/identity/auth.middleware';
import { createIdentityRouter } from './modules/identity/identity.routes';
import { IdentityService } from './modules/identity/identity.service';
import { BcryptPasswordHasher } from './modules/identity/password-hasher';
import {
  JwtTokenService,
  parseDurationSeconds,
} from './modules/identity/token-service';
import { PrismaUsersRepository } from './modules/users/users.repository';
import { UsersService } from './modules/users/users.service';
import { createHealthHandler } from './observability/health';
import type { Clock } from './shared/clock/clock';
import { NotFoundError } from './shared/errors/app-error';
import type { AppLogger } from './shared/logging/logger';

export interface AppDependencies {
  clock: Clock;
  logger: AppLogger;
  checkDatabase: () => Promise<boolean>;
  corsOrigin: string;
  authRouter?: Router;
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

  if (deps.authRouter) {
    app.use('/api/auth', deps.authRouter);
  }

  app.use((_req, _res, next) => {
    next(new NotFoundError('Route not found'));
  });

  app.use(errorHandlerMiddleware);

  return app;
}

export function createConfiguredApp(options: {
  prisma: PrismaClient;
  env: EnvConfig;
  clock: Clock;
  logger: AppLogger;
}): Express {
  const usersRepository = new PrismaUsersRepository(options.prisma);
  const usersService = new UsersService(usersRepository);
  const passwordHasher = new BcryptPasswordHasher(
    options.env.NODE_ENV === 'test' ? 4 : 10,
  );
  const tokenService = new JwtTokenService(
    options.env.JWT_SECRET,
    parseDurationSeconds(options.env.JWT_EXPIRES_IN),
    options.clock,
  );
  const identityService = new IdentityService(
    usersService,
    passwordHasher,
    tokenService,
  );
  const { authenticate } = createAuthMiddleware(tokenService, identityService);
  const authRouter = createIdentityRouter(identityService, authenticate);

  return createApp({
    clock: options.clock,
    logger: options.logger,
    checkDatabase: () => checkDatabaseHealth(options.prisma),
    corsOrigin: options.env.CORS_ORIGIN,
    authRouter,
  });
}
