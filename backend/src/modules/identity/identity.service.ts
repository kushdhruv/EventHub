import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../shared/errors/app-error';
import type { PublicUser, UsersService } from '../users/users.service';
import { normalizeEmail, toPublicUser } from '../users/users.service';
import type { LoginInput, RegisterInput } from './identity.schemas';
import type { PasswordHasher } from './password-hasher';
import type { TokenService } from './token-service';

export interface AuthResult {
  user: PublicUser;
  token: string;
}

/**
 * Identity boundary owning registration, password verification, JWT issuance,
 * and authoritative database role verification.
 */
export class IdentityService {
  constructor(
    private readonly usersService: UsersService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const email = normalizeEmail(input.email);
    const existing = await this.usersService.findByEmail(email);
    if (existing) {
      throw new ConflictError('Email is already registered', 'EMAIL_ALREADY_EXISTS');
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    // Public registration is strictly restricted to USER accounts.
    const user = await this.usersService.createUser({
      name: input.name.trim(),
      email,
      passwordHash,
      role: 'USER',
    });

    const token = this.tokenService.sign({ userId: user.id, role: user.role });
    return {
      user: toPublicUser(user),
      token,
    };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const email = normalizeEmail(input.email);
    const user = await this.usersService.findByEmail(email);
    if (!user || !user.passwordHash) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordMatches = await this.passwordHasher.verify(
      input.password,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const token = this.tokenService.sign({ userId: user.id, role: user.role });
    return {
      user: toPublicUser(user),
      token,
    };
  }

  async getAuthenticatedUser(userId: string): Promise<PublicUser> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedError('Authenticated user not found');
    }
    return toPublicUser(user);
  }

  async assertAdmin(userId: string): Promise<PublicUser> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedError('Authenticated user not found');
    }
    if (user.role !== 'ADMIN') {
      throw new ForbiddenError('Administrator privileges required');
    }
    return toPublicUser(user);
  }
}
