import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { isSupportedCurrencyCode } from '../../shared/money/money';
import { parseWithSchema } from '../../shared/validation/validate';
import type { AuthMiddleware } from '../identity/auth.middleware';
import { toPublicUser, type UsersService } from './users.service';

const preferencesSchema = z
  .object({
    preferredCurrency: z
      .string()
      .trim()
      .toUpperCase()
      .refine(isSupportedCurrencyCode, 'Unsupported currency code'),
  })
  .strict();

export function createUsersRouter(
  usersService: UsersService,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();
  router.use(authenticate);

  router.patch(
    '/me/preferences',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = parseWithSchema(preferencesSchema, req.body);
        const updated = await usersService.updatePreferredCurrency(
          req.auth!.userId,
          input.preferredCurrency,
        );
        res.status(200).json({ user: toPublicUser(updated) });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
