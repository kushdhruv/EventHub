import type { PrismaClient } from '@prisma/client';
import type { PrismaTx } from '../inventory/inventory.service';
import type {
  BookingPaymentCoordinator,
  PayableBookingSnapshot,
} from '../payments/payments.service';

/**
 * Bookings-owned adapter exposing narrow state transitions for PaymentsService
 * so Payments never accesses the bookings repository directly.
 */
export class PrismaBookingPaymentCoordinator implements BookingPaymentCoordinator {
  constructor(private readonly prisma: PrismaClient) {}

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
    const result = await this.client(tx).booking.updateMany({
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
    return result.count === 1;
  }
}
