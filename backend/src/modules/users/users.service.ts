import type { UserRole } from '@prisma/client';
import type { CreateUserData, UserRecord, UsersRepository } from './users.repository';

export type { UserRecord };

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  preferredCurrency: string;
  createdAt: Date;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    preferredCurrency: user.preferredCurrency,
    createdAt: user.createdAt,
  };
}

export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.usersRepository.findByEmail(normalizeEmail(email));
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.usersRepository.findById(id);
  }

  async createUser(
    input: Omit<CreateUserData, 'role'> & { role?: UserRole },
  ): Promise<UserRecord> {
    return this.usersRepository.create({
      name: input.name.trim(),
      email: normalizeEmail(input.email),
      passwordHash: input.passwordHash,
      role: input.role ?? 'USER',
      ...(input.preferredCurrency
        ? { preferredCurrency: input.preferredCurrency.toUpperCase() }
        : {}),
    });
  }

  async updatePreferredCurrency(
    userId: string,
    preferredCurrency: string,
  ): Promise<UserRecord> {
    if (!this.usersRepository.updatePreferredCurrency) {
      throw new Error('updatePreferredCurrency is not supported');
    }
    return this.usersRepository.updatePreferredCurrency(
      userId,
      preferredCurrency.toUpperCase(),
    );
  }
}
