import type {
  NotificationChannel,
  NotificationStatus,
  PrismaClient,
} from '@prisma/client';
import { Prisma } from '@prisma/client';

export interface NotificationRecord {
  id: string;
  userId: string;
  eventType: string;
  channel: NotificationChannel;
  recipient: string;
  subject: string;
  body: string;
  deduplicationKey: string;
  status: NotificationStatus;
  attempts: number;
  lastError: string | null;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationsRepository {
  findUserEmailAndName(
    userId: string,
  ): Promise<{ email: string; name: string } | null>;
  findByDeduplicationKey(
    deduplicationKey: string,
  ): Promise<NotificationRecord | null>;
  createOrGetByDeduplicationKey(data: {
    userId: string;
    eventType: string;
    channel: NotificationChannel;
    recipient: string;
    subject: string;
    body: string;
    deduplicationKey: string;
  }): Promise<NotificationRecord>;
  markSent(id: string, sentAt: Date, attempts: number): Promise<void>;
  markFailed(id: string, attempts: number, lastError: string): Promise<void>;
  findByUserId(userId: string): Promise<NotificationRecord[]>;
}

export class PrismaNotificationsRepository implements NotificationsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findUserEmailAndName(
    userId: string,
  ): Promise<{ email: string; name: string } | null> {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    });
  }

  async findByDeduplicationKey(
    deduplicationKey: string,
  ): Promise<NotificationRecord | null> {
    return this.prisma.notification.findUnique({
      where: { deduplicationKey },
    });
  }

  async createOrGetByDeduplicationKey(data: {
    userId: string;
    eventType: string;
    channel: NotificationChannel;
    recipient: string;
    subject: string;
    body: string;
    deduplicationKey: string;
  }): Promise<NotificationRecord> {
    try {
      return await this.prisma.notification.create({
        data: {
          ...data,
          status: 'PENDING',
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.findByDeduplicationKey(data.deduplicationKey);
        if (existing) {
          return existing;
        }
      }
      throw error;
    }
  }

  async markSent(id: string, sentAt: Date, attempts: number): Promise<void> {
    await this.prisma.notification.update({
      where: { id },
      data: {
        status: 'SENT',
        sentAt,
        attempts,
        lastError: null,
      },
    });
  }

  async markFailed(
    id: string,
    attempts: number,
    lastError: string,
  ): Promise<void> {
    await this.prisma.notification.update({
      where: { id },
      data: {
        status: 'FAILED',
        attempts,
        lastError,
      },
    });
  }

  async findByUserId(userId: string): Promise<NotificationRecord[]> {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }],
    });
  }
}
