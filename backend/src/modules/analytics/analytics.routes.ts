import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import type { AuthMiddleware } from '../identity/auth.middleware';
import {
  recommendationsQuerySchema,
  trackAnalyticsSchema,
} from './analytics.schemas';
import type { AnalyticsService } from './analytics.service';

export function createAnalyticsRouter(
  analyticsService: AnalyticsService,
  authenticate: AuthMiddleware,
  requireAdmin: AuthMiddleware,
): Router {
  const router = Router();
  router.use(authenticate);

  router.post('/track', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parseWithSchema(trackAnalyticsSchema, req.body);
      await analyticsService.trackInteraction(req.auth?.userId, input);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  router.get(
    '/summary',
    requireAdmin,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const summary = await analyticsService.getAdminSummary(req.auth!);
        res.status(200).json(summary);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

export function createRecommendationsRouter(
  analyticsService: AnalyticsService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    '/recommendations',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = parseWithSchema(recommendationsQuerySchema, req.query);
        const result = await analyticsService.getRecommendations(
          req.auth!,
          query.limit,
          query.displayCurrency,
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
