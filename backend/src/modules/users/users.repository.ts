import type { PrismaClient, UserRole } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string | null;
  role: UserRole;
  preferredCurrency: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserData {
  name: string;
  email: string;
  passwordHash: string | null;
  role: UserRole;
  preferredCurrency?: string;
}

export interface UsersRepository {
  findByEmail(normalizedEmail: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(data: CreateUserData): Promise<UserRecord>;
  updatePreferredCurrency?(userId: string, preferredCurrency: string): Promise<UserRecord>;
}

export class PrismaUsersRepository implements UsersRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByEmail(normalizedEmail: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  async create(data: CreateUserData): Promise<UserRecord> {
    try {
      return await this.prisma.user.create({
        data: {
          name: data.name,
          email: data.email,
          passwordHash: data.passwordHash,
          role: data.role,
          ...(data.preferredCurrency ? { preferredCurrency: data.preferredCurrency } : {}),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictError('Email is already registered', 'EMAIL_ALREADY_EXISTS');
      }
      throw error;
    }
  }

  async updatePreferredCurrency(
    userId: string,
    preferredCurrency: string,
  ): Promise<UserRecord> {
    try {
      return await this.prisma.user.update({
        where: { id: userId },
        data: { preferredCurrency },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundError('User not found');
      }
      throw error;
    }
  }
}
