import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { parseWithSchema } from '../../shared/validation/validate';
import { bookingIdParamSchema } from '../bookings/bookings.schemas';
import type { TicketingService } from './ticketing.service';

type AuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

const verifyQrSchema = z
  .object({
    qrPayloadToken: z.string().trim().min(10, 'qrPayloadToken is required'),
  })
  .strict();

export function createBookingTicketsRouter(
  ticketingService: TicketingService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    '/:id/tickets',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(bookingIdParamSchema, req.params);
        const items = await ticketingService.listBookingTickets(req.auth!, id);
        res.status(200).json({ items });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

export function createTicketsVerifyRouter(
  ticketingService: TicketingService,
  authenticate: AuthMiddleware,
  requireAdmin: AuthMiddleware,
): Router {
  const router = Router();

  router.post(
    '/verify',
    authenticate,
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { qrPayloadToken } = parseWithSchema(verifyQrSchema, req.body);
        const result = await ticketingService.verifyAndRedeemTicket(
          req.auth!,
          qrPayloadToken,
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
