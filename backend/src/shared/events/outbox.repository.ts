import type { OutboxStatus, Prisma, PrismaClient } from '@prisma/client';
import type { PrismaTx } from '../../modules/inventory/inventory.service';

export interface OutboxEventRecord {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  nextRetryAt: Date;
  lastError: string | null;
  createdAt: Date;
  publishedAt: Date | null;
}

export interface EnqueueOutboxInput {
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  nextRetryAt?: Date;
}

export interface OutboxRepository {
  enqueue(input: EnqueueOutboxInput, tx?: PrismaTx): Promise<OutboxEventRecord>;
  findDueEvents(now: Date, limit: number): Promise<OutboxEventRecord[]>;
  markPublished(id: string, publishedAt: Date): Promise<void>;
  markFailed(
    id: string,
    attempts: number,
    nextRetryAt: Date,
    lastError: string,
  ): Promise<void>;
}

function mapOutbox(row: {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Prisma.JsonValue;
  status: OutboxStatus;
  attempts: number;
  nextRetryAt: Date;
  lastError: string | null;
  createdAt: Date;
  publishedAt: Date | null;
}): OutboxEventRecord {
  return {
    ...row,
    payload: (row.payload ?? {}) as Record<string, unknown>,
  };
}

export class PrismaOutboxRepository implements OutboxRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private client(tx?: PrismaTx): PrismaClient | PrismaTx {
    return tx ?? this.prisma;
  }

  async enqueue(
    input: EnqueueOutboxInput,
    tx?: PrismaTx,
  ): Promise<OutboxEventRecord> {
    const created = await this.client(tx).outboxEvent.create({
      data: {
        eventType: input.eventType,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        payload: input.payload as Prisma.InputJsonValue,
        status: 'PENDING',
        ...(input.nextRetryAt !== undefined
          ? { nextRetryAt: input.nextRetryAt }
          : {}),
      },
    });
    return mapOutbox(created);
  }

  async findDueEvents(now: Date, limit: number): Promise<OutboxEventRecord[]> {
    const rows = await this.prisma.outboxEvent.findMany({
      where: {
        status: { in: ['PENDING', 'FAILED'] },
        nextRetryAt: { lte: now },
      },
      orderBy: [{ createdAt: 'asc' }],
      take: limit,
    });
    return rows.map(mapOutbox);
  }

  async markPublished(id: string, publishedAt: Date): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        status: 'PUBLISHED',
        publishedAt,
        lastError: null,
      },
    });
  }

  async markFailed(
    id: string,
    attempts: number,
    nextRetryAt: Date,
    lastError: string,
  ): Promise<void> {
    await this.prisma.outboxEvent.update({
      where: { id },
      data: {
        status: 'FAILED',
        attempts,
        nextRetryAt,
        lastError,
      },
    });
  }
}
