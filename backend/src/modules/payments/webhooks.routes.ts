import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { parseWithSchema } from '../../shared/validation/validate';
import type { PaymentsService } from './payments.service';

const webhookBodySchema = z.object({
  eventId: z.string().trim().min(1),
  eventType: z.enum([
    'payment.succeeded',
    'payment.failed',
    'refund.succeeded',
    'refund.failed',
  ]),
  providerReference: z.string().trim().min(1),
  failureReason: z.string().trim().optional(),
});

export function createWebhooksRouter(paymentsService: PaymentsService): Router {
  const router = Router();

  router.post(
    '/:provider',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const provider = req.params.provider ?? '';
        const signature = req.header('x-webhook-signature') ?? '';
        const rawBody = req.rawBody ?? JSON.stringify(req.body);
        const payload = parseWithSchema(webhookBodySchema, req.body);

        const result = await paymentsService.handleWebhook({
          provider,
          rawBody,
          signature,
          payload: {
            eventId: payload.eventId,
            eventType: payload.eventType,
            providerReference: payload.providerReference,
            ...(payload.failureReason !== undefined
              ? { failureReason: payload.failureReason }
              : {}),
          },
        });

        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
