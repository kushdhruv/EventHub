import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Clock } from '../../shared/clock/clock';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/errors/app-error';
import { parseWithSchema } from '../../shared/validation/validate';
import { normalizeEmail, toPublicUser, type PublicUser } from '../users/users.service';
import type { AuthMiddleware } from './auth.middleware';
import type { TokenService } from './token-service';

export const SUPPORTED_EXTERNAL_PROVIDERS = ['GOOGLE', 'GITHUB'] as const;
export type ExternalProvider = (typeof SUPPORTED_EXTERNAL_PROVIDERS)[number];

export interface VerifiedExternalClaims {
  provider: ExternalProvider;
  providerSubject: string;
  email: string;
  name: string;
}

export interface ExternalAuthProviderAdapter {
  issueDemoToken(input: VerifiedExternalClaims): string;
  verifyToken(
    provider: ExternalProvider,
    idToken: string,
  ): Promise<VerifiedExternalClaims>;
}

/**
 * Signed external OAuth token adapter for local/CI verification.
 * Uses HMAC-SHA256 + Clock-checked expiry rather than trusting unsigned client JSON;
 * production Google/GitHub JWKS adapters drop cleanly behind ExternalAuthProviderAdapter.
 */
export class DemoSignedExternalAuthAdapter implements ExternalAuthProviderAdapter {
  constructor(
    private readonly secret: string,
    private readonly clock: Clock,
  ) {}

  issueDemoToken(input: VerifiedExternalClaims): string {
    const payload = {
      ...input,
      email: normalizeEmail(input.email),
      exp: Math.floor(this.clock.now().getTime() / 1000) + 300,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = createHmac('sha256', this.secret).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  async verifyToken(
    provider: ExternalProvider,
    idToken: string,
  ): Promise<VerifiedExternalClaims> {
    const parts = idToken.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new UnauthorizedError('Invalid external identity token');
    }
    const [encoded, sig] = parts;
    const expectedSig = createHmac('sha256', this.secret)
      .update(encoded)
      .digest('base64url');
    const actualBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      actualBuf.length !== expectedBuf.length ||
      !timingSafeEqual(actualBuf, expectedBuf)
    ) {
      throw new UnauthorizedError('External identity signature mismatch');
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as Partial<VerifiedExternalClaims & { exp: number }>;

    const nowSec = Math.floor(this.clock.now().getTime() / 1000);
    if (
      parsed.provider !== provider ||
      typeof parsed.providerSubject !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.name !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowSec
    ) {
      throw new UnauthorizedError('Expired or invalid external identity token');
    }

    return {
      provider: parsed.provider,
      providerSubject: parsed.providerSubject,
      email: normalizeEmail(parsed.email),
      name: parsed.name.trim(),
    };
  }
}

export class ExternalIdentityService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly providerAdapter: ExternalAuthProviderAdapter,
    private readonly tokenService: TokenService,
  ) {}

  async authenticateWithExternalProvider(
    provider: ExternalProvider,
    idToken: string,
  ): Promise<{ user: PublicUser; token: string }> {
    const claims = await this.providerAdapter.verifyToken(provider, idToken);

    const existingIdentity = await this.prisma.externalIdentity.findUnique({
      where: {
        provider_providerSubject: {
          provider,
          providerSubject: claims.providerSubject,
        },
      },
      include: { user: true },
    });

    if (existingIdentity) {
      const token = this.tokenService.sign({
        userId: existingIdentity.user.id,
        role: existingIdentity.user.role,
      });
      return { user: toPublicUser(existingIdentity.user), token };
    }

    // Never merge silently onto an existing local account solely by mutable email address.
    const collision = await this.prisma.user.findUnique({
      where: { email: claims.email },
      select: { id: true },
    });
    if (collision) {
      throw new ConflictError(
        'An EventHub account with this email already exists. Sign in and link this provider from your profile.',
        'ACCOUNT_LINK_REQUIRED',
      );
    }

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: claims.name,
          email: claims.email,
          passwordHash: null,
          role: 'USER',
        },
      });
      await tx.externalIdentity.create({
        data: {
          userId: user.id,
          provider,
          providerSubject: claims.providerSubject,
          providerEmail: claims.email,
        },
      });
      return user;
    });

    const token = this.tokenService.sign({
      userId: createdUser.id,
      role: createdUser.role,
    });
    return { user: toPublicUser(createdUser), token };
  }

  async listLinkedIdentities(userId: string) {
    const identities = await this.prisma.externalIdentity.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        provider: true,
        providerEmail: true,
        createdAt: true,
      },
    });
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    return {
      hasPassword: Boolean(user?.passwordHash),
      identities,
    };
  }

  async linkExternalProvider(
    userId: string,
    provider: ExternalProvider,
    idToken: string,
  ) {
    const claims = await this.providerAdapter.verifyToken(provider, idToken);

    const existing = await this.prisma.externalIdentity.findUnique({
      where: {
        provider_providerSubject: {
          provider,
          providerSubject: claims.providerSubject,
        },
      },
    });
    if (existing && existing.userId !== userId) {
      throw new ConflictError(
        'This external account is already linked to another EventHub user',
        'EXTERNAL_IDENTITY_ALREADY_LINKED',
      );
    }

    if (!existing) {
      await this.prisma.externalIdentity.upsert({
        where: { userId_provider: { userId, provider } },
        update: {
          providerSubject: claims.providerSubject,
          providerEmail: claims.email,
        },
        create: {
          userId,
          provider,
          providerSubject: claims.providerSubject,
          providerEmail: claims.email,
        },
      });
    }

    return this.listLinkedIdentities(userId);
  }

  async unlinkExternalProvider(
    userId: string,
    provider: ExternalProvider,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { externalIdentities: true },
    });
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const target = user.externalIdentities.find((i) => i.provider === provider);
    if (!target) {
      throw new NotFoundError('Linked external identity not found');
    }

    const remainingProviders = user.externalIdentities.length - 1;
    if (!user.passwordHash && remainingProviders === 0) {
      throw new ConflictError(
        'Cannot unlink your only sign-in method without a password',
        'LAST_AUTH_METHOD',
      );
    }

    await this.prisma.externalIdentity.delete({
      where: { id: target.id },
    });
  }
}

const providerSchema = z.enum(SUPPORTED_EXTERNAL_PROVIDERS);

const externalLoginSchema = z
  .object({
    provider: providerSchema,
    idToken: z.string().trim().min(10),
  })
  .strict();

const demoTokenSchema = z
  .object({
    provider: providerSchema,
    providerSubject: z.string().trim().min(2).max(128),
    email: z.string().trim().email(),
    name: z.string().trim().min(2).max(100),
  })
  .strict();

export function createExternalIdentityRouter(
  service: ExternalIdentityService,
  demoAdapter: ExternalAuthProviderAdapter,
  authenticate: AuthMiddleware,
): Router {
  const router = Router();

  router.post(
    '/demo-token',
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = parseWithSchema(demoTokenSchema, req.body);
        const idToken = demoAdapter.issueDemoToken(input);
        res.status(200).json({ idToken });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parseWithSchema(externalLoginSchema, req.body);
      const result = await service.authenticateWithExternalProvider(
        input.provider,
        input.idToken,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get(
    '/',
    authenticate,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await service.listLinkedIdentities(req.auth!.userId);
        res.status(200).json(data);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/link',
    authenticate,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const input = parseWithSchema(externalLoginSchema, req.body);
        const data = await service.linkExternalProvider(
          req.auth!.userId,
          input.provider,
          input.idToken,
        );
        res.status(200).json(data);
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    '/:provider',
    authenticate,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const provider = parseWithSchema(
          providerSchema,
          String(req.params.provider ?? '').toUpperCase(),
        );
        await service.unlinkExternalProvider(req.auth!.userId, provider);
        res.status(204).send();
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
