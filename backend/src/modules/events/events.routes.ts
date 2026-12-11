import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import {
  addInventorySchema,
  createEventSchema,
  searchEventsQuerySchema,
  updateEventSchema,
  uuidParamSchema,
} from './events.schemas';
import type { EventsService } from './events.service';

type AuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

export function createEventsRouter(
  eventsService: EventsService,
  authenticate: AuthMiddleware,
  requireAdmin: AuthMiddleware,
): Router {
  const router = Router();

  router.use(authenticate);

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = parseWithSchema(searchEventsQuerySchema, req.query);
      const result = await eventsService.searchEvents(req.auth!, query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = parseWithSchema(uuidParamSchema, req.params);
      const event = await eventsService.getEventById(req.auth!, id);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/',
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = parseWithSchema(createEventSchema, req.body);
        const event = await eventsService.createEvent(req.auth!, input);
        res.status(201).json({ event });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:id',
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(uuidParamSchema, req.params);
        const input = parseWithSchema(updateEventSchema, req.body);
        const event = await eventsService.updateEvent(req.auth!, id, input);
        res.status(200).json({ event });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/:id/inventory',
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(uuidParamSchema, req.params);
        const { additionalSeats } = parseWithSchema(addInventorySchema, req.body);
        const event = await eventsService.addInventory(
          req.auth!,
          id,
          additionalSeats,
        );
        res.status(200).json({ event });
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:id',
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { id } = parseWithSchema(uuidParamSchema, req.params);
        await eventsService.deleteEvent(req.auth!, id);
        res.status(204).send();
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
