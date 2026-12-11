import { Router, type NextFunction, type Request, type Response } from 'express';
import type { RefundsService } from '../refunds/refunds.service';
import type { PaymentsService } from './payments.service';

type AuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

export function createAdminPaymentsRouter(
  paymentsService: PaymentsService,
  refundsService: RefundsService,
  authenticate: AuthMiddleware,
  requireAdmin: AuthMiddleware,
): Router {
  const router = Router();

  router.post(
    '/reconcile',
    authenticate,
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const payments = await paymentsService.reconcilePendingPayments(
          req.auth!,
        );
        const refunds = await refundsService.reconcilePendingRefunds();
        res.status(200).json({ payments, refunds });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
