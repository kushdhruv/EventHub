import type { BookingStatus, PrismaClient } from '@prisma/client';
import { Prisma } from '@prisma/client';
import type { PrismaTx } from '../inventory/inventory.service';

export interface BookingEventSummary {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: string;
  startsAt: Date;
}

export interface BookingRecord {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  unitPriceMinor: number;
  totalPriceMinor: number;
  currencyCode: string;
  bookedAt: Date;
  status: BookingStatus;
  cancelledAt: Date | null;
  expiresAt: Date | null;
}

export interface BookingWithEventRecord extends BookingRecord {
  event: BookingEventSummary;
}

export interface CreateBookingData {
  userId: string;
  eventId: string;
  tickets: number;
  unitPriceMinor: number;
  totalPriceMinor: number;
  currencyCode: string;
  bookedAt: Date;
  status: BookingStatus;
  expiresAt?: Date | null;
}

export interface IdempotencyRecordData {
  id: string;
  key: string;
  userId: string;
  requestFingerprint: string;
  bookingId: string | null;
  operationStatus: string;
  createdAt: Date;
  expiresAt: Date | null;
}

export interface BookingsRepository {
  create(data: CreateBookingData, tx?: PrismaTx): Promise<BookingWithEventRecord>;
  findByIdWithEvent(
    id: string,
    tx?: PrismaTx,
  ): Promise<BookingWithEventRecord | null>;
  findByUserId(userId: string): Promise<BookingWithEventRecord[]>;
  markCancelledIfConfirmed(
    id: string,
    cancelledAt: Date,
    tx?: PrismaTx,
  ): Promise<BookingWithEventRecord | null>;
  findIdempotencyRecord(
    userId: string,
    key: string,
    tx?: PrismaTx,
  ): Promise<IdempotencyRecordData | null>;
  createIdempotencyRecord(
    data: {
      key: string;
      userId: string;
      requestFingerprint: string;
      operationStatus: string;
    },
    tx?: PrismaTx,
  ): Promise<IdempotencyRecordData>;
  completeIdempotencyRecord(
    id: string,
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<void>;
}

const EVENT_SUMMARY_SELECT = {
  id: true,
  code: true,
  name: true,
  venue: true,
  category: true,
  startsAt: true,
} as const;

export function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

export class PrismaBookingsRepository implements BookingsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private client(tx?: PrismaTx): PrismaClient | PrismaTx {
    return tx ?? this.prisma;
  }

  async create(
    data: CreateBookingData,
    tx?: PrismaTx,
  ): Promise<BookingWithEventRecord> {
    return this.client(tx).booking.create({
      data: {
        userId: data.userId,
        eventId: data.eventId,
        tickets: data.tickets,
        unitPriceMinor: data.unitPriceMinor,
        totalPriceMinor: data.totalPriceMinor,
        currencyCode: data.currencyCode,
        bookedAt: data.bookedAt,
        status: data.status,
        ...(data.expiresAt !== undefined ? { expiresAt: data.expiresAt } : {}),
      },
      include: { event: { select: EVENT_SUMMARY_SELECT } },
    });
  }

  async findByIdWithEvent(
    id: string,
    tx?: PrismaTx,
  ): Promise<BookingWithEventRecord | null> {
    return this.client(tx).booking.findUnique({
      where: { id },
      include: { event: { select: EVENT_SUMMARY_SELECT } },
    });
  }

  async findByUserId(userId: string): Promise<BookingWithEventRecord[]> {
    return this.prisma.booking.findMany({
      where: { userId },
      include: { event: { select: EVENT_SUMMARY_SELECT } },
      orderBy: [{ bookedAt: 'desc' }, { id: 'desc' }],
    });
  }

  async markCancelledIfConfirmed(
    id: string,
    cancelledAt: Date,
    tx?: PrismaTx,
  ): Promise<BookingWithEventRecord | null> {
    const db = this.client(tx);
    const result = await db.booking.updateMany({
      where: {
        id,
        status: { in: ['RESERVED', 'PENDING_PAYMENT', 'CONFIRMED'] },
      },
      data: {
        status: 'CANCELLED',
        cancelledAt,
      },
    });
    if (result.count === 0) {
      return null;
    }
    return this.findByIdWithEvent(id, tx);
  }

  async findIdempotencyRecord(
    userId: string,
    key: string,
    tx?: PrismaTx,
  ): Promise<IdempotencyRecordData | null> {
    return this.client(tx).idempotencyRecord.findUnique({
      where: { userId_key: { userId, key } },
    });
  }

  async createIdempotencyRecord(
    data: {
      key: string;
      userId: string;
      requestFingerprint: string;
      operationStatus: string;
    },
    tx?: PrismaTx,
  ): Promise<IdempotencyRecordData> {
    return this.client(tx).idempotencyRecord.create({
      data,
    });
  }

  async completeIdempotencyRecord(
    id: string,
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<void> {
    await this.client(tx).idempotencyRecord.update({
      where: { id },
      data: {
        bookingId,
        operationStatus: 'COMPLETED',
      },
    });
  }
}
