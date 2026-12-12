import { Router, type NextFunction, type Request, type Response } from 'express';
import type { AuthMiddleware } from '../identity/auth.middleware';
import type { NotificationsService } from './notifications.service';

export function createNotificationsRouter(
  notificationsService: NotificationsService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const items = await notificationsService.listUserNotifications(req.auth!);
      res.status(200).json({ items });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
