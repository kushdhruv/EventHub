import cors from 'cors';
import express, { type Express, type Router } from 'express';
import helmet from 'helmet';
import type { PrismaClient } from '@prisma/client';
import type { EnvConfig } from './config/env';
import { checkDatabaseHealth } from './database/prisma';
import { errorHandlerMiddleware } from './middleware/error-handler';
import { requestIdMiddleware } from './middleware/request-id';
import { BookingLifecycle } from './modules/bookings/booking-lifecycle';
import { PrismaBookingPaymentCoordinator } from './modules/bookings/booking-payment-coordinator';
import { PrismaBookingsRepository } from './modules/bookings/bookings.repository';
import { createBookingsRouter } from './modules/bookings/bookings.routes';
import { BookingsService } from './modules/bookings/bookings.service';
import { createAuthMiddleware } from './modules/identity/auth.middleware';
import { createEventsRouter } from './modules/events/events.routes';
import { PrismaEventsRepository } from './modules/events/events.repository';
import { EventsService } from './modules/events/events.service';
import { createIdentityRouter } from './modules/identity/identity.routes';
import { IdentityService } from './modules/identity/identity.service';
import { BcryptPasswordHasher } from './modules/identity/password-hasher';
import {
  JwtTokenService,
  parseDurationSeconds,
} from './modules/identity/token-service';
import { GeneralAdmissionInventoryService } from './modules/inventory/inventory.service';
import type { PaymentProviderAdapter } from './modules/payments/payment-provider';
import { createAdminPaymentsRouter } from './modules/payments/admin-payments.routes';
import { PrismaPaymentsRepository } from './modules/payments/payments.repository';
import { createPaymentsRouter } from './modules/payments/payments.routes';
import { PaymentsService } from './modules/payments/payments.service';
import { SimulatedGatewayAdapter } from './modules/payments/simulated-gateway.adapter';
import { createWebhooksRouter } from './modules/payments/webhooks.routes';
import { PrismaRefundsRepository } from './modules/refunds/refunds.repository';
import { createRefundsRouter } from './modules/refunds/refunds.routes';
import { RefundsService } from './modules/refunds/refunds.service';
import { PrismaUsersRepository } from './modules/users/users.repository';
import { UsersService } from './modules/users/users.service';
import { createHealthHandler } from './observability/health';
import { AuthorizationService } from './shared/authorization/policy';
import type { Clock } from './shared/clock/clock';
import { NotFoundError } from './shared/errors/app-error';
import {
  InMemoryDomainEventBus,
  type DomainEventPublisher,
} from './shared/events/domain-event';
import type { AppLogger } from './shared/logging/logger';

export interface AppDependencies {
  clock: Clock;
  logger: AppLogger;
  checkDatabase: () => Promise<boolean>;
  corsOrigin: string;
  authRouter?: Router;
  eventsRouter?: Router;
  bookingsRouter?: Router;
  paymentsRouter?: Router;
  refundsRouter?: Router;
  webhooksRouter?: Router;
  adminPaymentsRouter?: Router;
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
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = buf.toString('utf8');
      },
    }),
  );
  app.use(requestIdMiddleware(deps.logger));

  app.get('/health', createHealthHandler(deps.clock, deps.checkDatabase));

  if (deps.authRouter) {
    app.use('/api/auth', deps.authRouter);
  }
  if (deps.eventsRouter) {
    app.use('/api/events', deps.eventsRouter);
  }
  if (deps.bookingsRouter) {
    app.use('/api/bookings', deps.bookingsRouter);
  }
  if (deps.paymentsRouter) {
    app.use('/api/bookings', deps.paymentsRouter);
  }
  if (deps.refundsRouter) {
    app.use('/api/bookings', deps.refundsRouter);
  }
  if (deps.webhooksRouter) {
    app.use('/api/webhooks/payments', deps.webhooksRouter);
  }
  if (deps.adminPaymentsRouter) {
    app.use('/api/admin/payments', deps.adminPaymentsRouter);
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
  eventBus?: DomainEventPublisher;
  paymentProvider?: PaymentProviderAdapter;
}): Express {
  const authz = new AuthorizationService();
  const eventBus = options.eventBus ?? new InMemoryDomainEventBus();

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
  const { authenticate, requireAdmin } = createAuthMiddleware(
    tokenService,
    identityService,
  );
  const authRouter = createIdentityRouter(identityService, authenticate);

  const inventoryService = new GeneralAdmissionInventoryService(options.prisma);
  const eventsRepository = new PrismaEventsRepository(options.prisma);
  const eventsService = new EventsService(
    eventsRepository,
    inventoryService,
    authz,
    options.clock,
    eventBus,
  );
  const eventsRouter = createEventsRouter(
    eventsService,
    authenticate,
    requireAdmin,
  );

  const bookingsRepository = new PrismaBookingsRepository(options.prisma);
  const bookingLifecycle = new BookingLifecycle();
  const bookingsService = new BookingsService(
    bookingsRepository,
    inventoryService,
    bookingLifecycle,
    authz,
    options.clock,
    eventBus,
    (fn) => options.prisma.$transaction((tx) => fn(tx)),
    options.env.RESERVATION_TTL_SECONDS,
  );
  const bookingsRouter = createBookingsRouter(bookingsService, authenticate);

  const paymentsRepository = new PrismaPaymentsRepository(options.prisma);
  const paymentProvider =
    options.paymentProvider ??
    new SimulatedGatewayAdapter(options.env.PAYMENT_WEBHOOK_SECRET);
  const bookingCoordinator = new PrismaBookingPaymentCoordinator(options.prisma);
  const paymentsService = new PaymentsService(
    paymentsRepository,
    paymentProvider,
    authz,
    options.clock,
    eventBus,
    (fn) => options.prisma.$transaction((tx) => fn(tx)),
    bookingCoordinator,
    bookingLifecycle,
  );
  const refundsRepository = new PrismaRefundsRepository(options.prisma);
  const refundsService = new RefundsService(
    refundsRepository,
    paymentsService,
    bookingCoordinator,
    paymentProvider,
    authz,
    options.clock,
    eventBus,
    (fn) => options.prisma.$transaction((tx) => fn(tx)),
  );
  paymentsService.setRefundOutcomeHandler(refundsService);

  const paymentsRouter = createPaymentsRouter(paymentsService, authenticate);
  const refundsRouter = createRefundsRouter(refundsService, authenticate);
  const webhooksRouter = createWebhooksRouter(paymentsService);
  const adminPaymentsRouter = createAdminPaymentsRouter(
    paymentsService,
    refundsService,
    authenticate,
    requireAdmin,
  );

  return createApp({
    clock: options.clock,
    logger: options.logger,
    checkDatabase: () => checkDatabaseHealth(options.prisma),
    corsOrigin: options.env.CORS_ORIGIN,
    authRouter,
    eventsRouter,
    bookingsRouter,
    paymentsRouter,
    refundsRouter,
    webhooksRouter,
    adminPaymentsRouter,
  });
}
