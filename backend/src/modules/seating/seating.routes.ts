import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import { uuidParamSchema } from '../events/events.schemas';
import type { AuthMiddleware } from '../identity/auth.middleware';
import {
  createCategorySchema,
  generateSeatsSchema,
} from './seating.schemas';
import type { SeatingService } from './seating.service';

export function createSeatingRouter(
  seatingService: SeatingService,
  authenticate: AuthMiddleware,
  requireAdmin: AuthMiddleware,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    '/:id/options',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(uuidParamSchema, req.params);
        const options = await seatingService.getEventOptions(req.auth!, id);
        res.status(200).json(options);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:id/categories',
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(uuidParamSchema, req.params);
        const input = parseWithSchema(createCategorySchema, req.body);
        const category = await seatingService.createCategory(req.auth!, id, input);
        res.status(201).json({ category });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:id/seats/generate',
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(uuidParamSchema, req.params);
        const input = parseWithSchema(generateSeatsSchema, req.body);
        const seats = await seatingService.generateSeats(req.auth!, id, input);
        res.status(201).json({ seats });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
