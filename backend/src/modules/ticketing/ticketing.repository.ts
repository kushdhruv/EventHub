import type { PrismaClient, TicketStatus } from '@prisma/client';
import type { PrismaTx } from '../inventory/inventory.service';

export interface TicketRecord {
  id: string;
  bookingId: string;
  eventId: string;
  userId: string;
  ticketNumber: number;
  uniqueTicketCode: string;
  qrPayloadToken: string;
  ticketStatus: TicketStatus;
  issuedAt: Date;
  usedAt: Date | null;
  cancelledAt: Date | null;
}

export interface CreateTicketData {
  id: string;
  bookingId: string;
  eventId: string;
  userId: string;
  ticketNumber: number;
  uniqueTicketCode: string;
  qrPayloadToken: string;
  issuedAt: Date;
}

export interface TicketingRepository {
  createMany(data: CreateTicketData[], tx?: PrismaTx): Promise<TicketRecord[]>;
  findByBookingId(bookingId: string, tx?: PrismaTx): Promise<TicketRecord[]>;
  findById(id: string, tx?: PrismaTx): Promise<TicketRecord | null>;
  markUsedIfIssued(
    id: string,
    uniqueTicketCode: string,
    usedAt: Date,
    tx?: PrismaTx,
  ): Promise<TicketRecord | null>;
  cancelIssuedByBookingId(
    bookingId: string,
    cancelledAt: Date,
    tx?: PrismaTx,
  ): Promise<number>;
}

export class PrismaTicketingRepository implements TicketingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private client(tx?: PrismaTx): PrismaClient | PrismaTx {
    return tx ?? this.prisma;
  }

  async createMany(
    data: CreateTicketData[],
    tx?: PrismaTx,
  ): Promise<TicketRecord[]> {
    const db = this.client(tx);
    await db.ticket.createMany({
      data: data.map((t) => ({
        id: t.id,
        bookingId: t.bookingId,
        eventId: t.eventId,
        userId: t.userId,
        ticketNumber: t.ticketNumber,
        uniqueTicketCode: t.uniqueTicketCode,
        qrPayloadToken: t.qrPayloadToken,
        ticketStatus: 'ISSUED',
        issuedAt: t.issuedAt,
      })),
    });
    const first = data[0];
    if (!first) return [];
    return this.findByBookingId(first.bookingId, tx);
  }

  async findByBookingId(
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<TicketRecord[]> {
    return this.client(tx).ticket.findMany({
      where: { bookingId },
      orderBy: { ticketNumber: 'asc' },
    });
  }

  async findById(id: string, tx?: PrismaTx): Promise<TicketRecord | null> {
    return this.client(tx).ticket.findUnique({
      where: { id },
    });
  }

  async markUsedIfIssued(
    id: string,
    uniqueTicketCode: string,
    usedAt: Date,
    tx?: PrismaTx,
  ): Promise<TicketRecord | null> {
    const db = this.client(tx);
    const updated = await db.ticket.updateMany({
      where: {
        id,
        uniqueTicketCode,
        ticketStatus: 'ISSUED',
      },
      data: {
        ticketStatus: 'USED',
        usedAt,
      },
    });
    if (updated.count === 0) {
      return null;
    }
    return this.findById(id, tx);
  }

  async cancelIssuedByBookingId(
    bookingId: string,
    cancelledAt: Date,
    tx?: PrismaTx,
  ): Promise<number> {
    const res = await this.client(tx).ticket.updateMany({
      where: {
        bookingId,
        ticketStatus: 'ISSUED',
      },
      data: {
        ticketStatus: 'CANCELLED',
        cancelledAt,
      },
    });
    return res.count;
  }
}
