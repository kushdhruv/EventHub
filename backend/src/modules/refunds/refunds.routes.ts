import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import {
  bookingIdParamSchema,
  idempotencyKeySchema,
} from '../bookings/bookings.schemas';
import { createRefundSchema } from './refunds.schemas';
import type { RefundsService } from './refunds.service';

type AuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

export function createRefundsRouter(
  refundsService: RefundsService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();

  router.use(authenticate);

  router.post(
    '/:id/refunds',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(bookingIdParamSchema, req.params);
        const input = parseWithSchema(createRefundSchema, req.body);
        const rawKey = req.header('idempotency-key');
        const idempotencyKey =
          rawKey !== undefined
            ? parseWithSchema(idempotencyKeySchema, rawKey)
            : `auto-refund-${id}`;

        const result = await refundsService.requestRefund(
          req.auth!,
          id,
          input,
          idempotencyKey,
        );
        res.status(result.replayed ? 200 : 201).json({ refund: result.refund });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    '/:id/refunds',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(bookingIdParamSchema, req.params);
        const items = await refundsService.listBookingRefunds(req.auth!, id);
        res.status(200).json({ items });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
