import { Router, type NextFunction, type Request, type Response } from 'express';
import { parseWithSchema } from '../../shared/validation/validate';
import type { AuthMiddleware } from './auth.middleware';
import { loginSchema, registerSchema } from './identity.schemas';
import type { IdentityService } from './identity.service';

export function createIdentityRouter(
  identityService: IdentityService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();

  router.post('/register', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parseWithSchema(registerSchema, req.body);
      const result = await identityService.register(input);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parseWithSchema(loginSchema, req.body);
      const result = await identityService.login(input);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', authenticate, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await identityService.getAuthenticatedUser(req.auth!.userId);
      res.status(200).json({ user });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
