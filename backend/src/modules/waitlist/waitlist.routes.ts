import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import { uuidParamSchema } from '../events/events.schemas';
import type { AuthMiddleware } from '../identity/auth.middleware';
import {
  joinWaitlistSchema,
  waitlistEntryIdParamSchema,
} from './waitlist.schemas';
import type { WaitlistService } from './waitlist.service';

export function createEventWaitlistRouter(
  waitlistService: WaitlistService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();
  router.use(authenticate);

  router.post(
    '/:id/waitlist',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(uuidParamSchema, req.params);
        const input = parseWithSchema(joinWaitlistSchema, req.body);
        const result = await waitlistService.joinWaitlist(req.auth!, id, input);
        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

export function createWaitlistRouter(
  waitlistService: WaitlistService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const items = await waitlistService.listMyWaitlist(req.auth!);
      res.status(200).json({ items });
    } catch (error) {
      next(error);
    }
  });

  router.delete(
    '/:id',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(waitlistEntryIdParamSchema, req.params);
        await waitlistService.leaveWaitlist(req.auth!, id);
        res.status(204).send();
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
