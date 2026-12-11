import type { Prisma, PrismaClient } from '@prisma/client';
import { NotFoundError, ValidationError } from '../../shared/errors/app-error';

export type PrismaTx = Prisma.TransactionClient;

export interface InventoryService {
  getAvailability(eventId: string, tx?: PrismaTx): Promise<number>;
  increaseInventory(
    eventId: string,
    additionalSeats: number,
    tx?: PrismaTx,
  ): Promise<number>;
}

/**
 * General admission inventory service backed by PostgreSQL atomic updates.
 * Isolated behind InventoryService so future ticket categories and assigned-seat
 * strategies can plug in without modifying Events or Bookings controllers.
 */
export class GeneralAdmissionInventoryService implements InventoryService {
  constructor(private readonly prisma: PrismaClient) {}

  private client(tx?: PrismaTx): PrismaClient | PrismaTx {
    return tx ?? this.prisma;
  }

  async getAvailability(eventId: string, tx?: PrismaTx): Promise<number> {
    const event = await this.client(tx).event.findUnique({
      where: { id: eventId },
      select: { seatsAvailable: true, archivedAt: true },
    });
    if (!event || event.archivedAt !== null) {
      throw new NotFoundError('Event not found');
    }
    return event.seatsAvailable;
  }

  async increaseInventory(
    eventId: string,
    additionalSeats: number,
    tx?: PrismaTx,
  ): Promise<number> {
    if (!Number.isSafeInteger(additionalSeats) || additionalSeats <= 0) {
      throw new ValidationError('additionalSeats must be a positive integer');
    }

    const db = this.client(tx);
    const updated = await db.$queryRaw<Array<{ seats_available: number }>>`
      UPDATE events
      SET seats_available = seats_available + ${additionalSeats},
          updated_at = NOW()
      WHERE id = ${eventId}::uuid
        AND archived_at IS NULL
      RETURNING seats_available
    `;

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Event not found');
    }
    return row.seats_available;
  }
}
