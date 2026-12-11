import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import { createBookingSchema } from './bookings.schemas';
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

  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parseWithSchema(createBookingSchema, req.body);
      const booking = await bookingsService.createBooking(req.auth!, input);
      res.status(201).json({ booking });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
