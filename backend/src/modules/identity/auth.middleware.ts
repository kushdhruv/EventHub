import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../../shared/errors/app-error';
import type { AuthSubject } from '../../shared/authorization/policy';
import type { IdentityService } from './identity.service';
import type { TokenService } from './token-service';

export type AuthMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthSubject;
    }
  }
}

function extractBearerToken(req: Request): string {
  const header = req.header('authorization');
  if (!header) {
    throw new UnauthorizedError('Authorization header is required');
  }
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new UnauthorizedError('Bearer token is required');
  }
  return token;
}

export function createAuthMiddleware(
  tokenService: TokenService,
  identityService: IdentityService,
) {
  const authenticate = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const token = extractBearerToken(req);
      const claims = tokenService.verify(token);
      const user = await identityService.getAuthenticatedUser(claims.userId);
      req.auth = {
        userId: user.id,
        role: user.role,
      };
      next();
    } catch (error) {
      next(error);
    }
  };

  const requireAdmin = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const admin = await identityService.assertAdmin(req.auth.userId);
      req.auth = {
        userId: admin.id,
        role: admin.role,
      };
      next();
    } catch (error) {
      next(error);
    }
  };

  return { authenticate, requireAdmin };
}
