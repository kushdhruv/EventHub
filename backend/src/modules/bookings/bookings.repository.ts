import type { BookingStatus, PrismaClient } from '@prisma/client';
import type { PrismaTx } from '../inventory/inventory.service';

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

export interface CreateBookingData {
  userId: string;
  eventId: string;
  tickets: number;
  unitPriceMinor: number;
  totalPriceMinor: number;
  currencyCode: string;
  bookedAt: Date;
  status: BookingStatus;
}

export interface BookingsRepository {
  create(data: CreateBookingData, tx?: PrismaTx): Promise<BookingRecord>;
}

export class PrismaBookingsRepository implements BookingsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private client(tx?: PrismaTx): PrismaClient | PrismaTx {
    return tx ?? this.prisma;
  }

  async create(data: CreateBookingData, tx?: PrismaTx): Promise<BookingRecord> {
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
      },
    });
  }
}
