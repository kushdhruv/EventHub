import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import {
  bookingIdParamSchema,
  createBookingSchema,
  idempotencyKeySchema,
} from './bookings.schemas';
import type { BookingsService } from './bookings.service';

type AuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

export function createBookingsRouter(
  bookingsService: BookingsService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const items = await bookingsService.listUserBookings(req.auth!);
      res.status(200).json({ items });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/reserve',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = parseWithSchema(createBookingSchema, req.body);
        const rawKey = req.header('idempotency-key');
        const idempotencyKey =
          rawKey !== undefined
            ? parseWithSchema(idempotencyKeySchema, rawKey)
            : undefined;

        const result = await bookingsService.createReservation(
          req.auth!,
          input,
          idempotencyKey,
        );
        res.status(result.replayed ? 200 : 201).json({ booking: result.booking });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = parseWithSchema(bookingIdParamSchema, req.params);
      const booking = await bookingsService.getBookingById(req.auth!, id);
      res.status(200).json({ booking });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parseWithSchema(createBookingSchema, req.body);
      const rawKey = req.header('idempotency-key');
      const idempotencyKey =
        rawKey !== undefined
          ? parseWithSchema(idempotencyKeySchema, rawKey)
          : undefined;

      const result = await bookingsService.createBooking(
        req.auth!,
        input,
        idempotencyKey,
      );
      res.status(result.replayed ? 200 : 201).json({ booking: result.booking });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/:id/cancel',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(bookingIdParamSchema, req.params);
        const booking = await bookingsService.cancelBooking(req.auth!, id);
        res.status(200).json({ booking });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
