import type { PrismaClient } from '@prisma/client';
import type { OutboxRepository } from '../../shared/events/outbox.repository';
import type { PrismaTx } from '../inventory/inventory.service';
import type {
  BookingPaymentCoordinator,
  PayableBookingSnapshot,
} from '../payments/payments.service';
import type { BookingTicketingPort } from '../ticketing/ticketing.service';

/**
 * Bookings-owned adapter exposing narrow state transitions for PaymentsService
 * so Payments never accesses the bookings repository directly.
 */
export class PrismaBookingPaymentCoordinator implements BookingPaymentCoordinator {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly ticketingPort?: BookingTicketingPort,
    private readonly outboxRepository?: OutboxRepository,
  ) {}

  private client(tx?: PrismaTx): PrismaClient | PrismaTx {
    return tx ?? this.prisma;
  }

  async getBookingSnapshot(
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<PayableBookingSnapshot | null> {
    return this.client(tx).booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        referenceCode: true,
        userId: true,
        eventId: true,
        tickets: true,
        totalPriceMinor: true,
        currencyCode: true,
        status: true,
        expiresAt: true,
      },
    });
  }

  async lockBookingRow(bookingId: string, tx: PrismaTx): Promise<void> {
    await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
  }

  async markPendingPaymentIfReserved(
    bookingId: string,
    now: Date,
    tx?: PrismaTx,
  ): Promise<void> {
    await this.client(tx).booking.updateMany({
      where: {
        id: bookingId,
        status: 'RESERVED',
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: { status: 'PENDING_PAYMENT' },
    });
  }

  async confirmIfPayable(
    bookingId: string,
    now: Date,
    tx?: PrismaTx,
  ): Promise<boolean> {
    const db = this.client(tx);
    const result = await db.booking.updateMany({
      where: {
        id: bookingId,
        status: { in: ['RESERVED', 'PENDING_PAYMENT'] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      data: {
        status: 'CONFIRMED',
        expiresAt: null,
      },
    });
    if (result.count !== 1) {
      return false;
    }

    const confirmed = await db.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        referenceCode: true,
        userId: true,
        eventId: true,
        tickets: true,
        totalPriceMinor: true,
        currencyCode: true,
      },
    });
    if (confirmed) {
      await db.eventSeat.updateMany({
        where: { bookingId: confirmed.id, status: 'RESERVED' },
        data: { status: 'BOOKED' },
      });
      await db.waitlistEntry.updateMany({
        where: { promotedBookingId: confirmed.id, status: 'PROMOTED' },
        data: { expiresAt: null },
      });
      if (this.ticketingPort) {
        await this.ticketingPort.issueTicketsForBooking(
          {
            bookingId: confirmed.id,
            eventId: confirmed.eventId,
            userId: confirmed.userId,
            tickets: confirmed.tickets,
          },
          tx,
        );
      }
      if (this.outboxRepository) {
        await this.outboxRepository.enqueue(
          {
            eventType: 'booking.confirmed',
            aggregateType: 'Booking',
            aggregateId: confirmed.id,
            payload: {
              bookingId: confirmed.id,
              bookingRef: confirmed.referenceCode,
              eventId: confirmed.eventId,
              userId: confirmed.userId,
              tickets: confirmed.tickets,
              totalPriceMinor: confirmed.totalPriceMinor,
              currencyCode: confirmed.currencyCode,
            },
          },
          tx,
        );
      }
    }

    return true;
  }
}
