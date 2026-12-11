import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import {
  bookingIdParamSchema,
  idempotencyKeySchema,
} from '../bookings/bookings.schemas';
import type { PaymentsService } from './payments.service';

type AuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

export function createPaymentsRouter(
  paymentsService: PaymentsService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();

  router.use(authenticate);

  router.post(
    '/:id/payments',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(bookingIdParamSchema, req.params);
        const rawKey = req.header('idempotency-key');
        const idempotencyKey =
          rawKey !== undefined
            ? parseWithSchema(idempotencyKeySchema, rawKey)
            : `auto-${id}`;

        const result = await paymentsService.initiatePayment(
          req.auth!,
          id,
          idempotencyKey,
        );
        res.status(result.replayed ? 200 : 201).json({
          payment: result.payment,
          ...(result.checkoutUrl !== undefined
            ? { checkoutUrl: result.checkoutUrl }
            : {}),
        });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/:id/payments',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(bookingIdParamSchema, req.params);
        const items = await paymentsService.listBookingPayments(req.auth!, id);
        res.status(200).json({ items });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
