import type { Prisma, PrismaClient } from '@prisma/client';
import {
  InsufficientInventoryError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../shared/errors/app-error';

export type PrismaTx = Prisma.TransactionClient;

export interface InventoryReservation {
  eventId: string;
  priceMinor: number;
  currencyCode: string;
  seatsAvailableAfter: number;
}

export interface InventoryService {
  getAvailability(eventId: string, tx?: PrismaTx): Promise<number>;
  increaseInventory(
    eventId: string,
    additionalSeats: number,
    tx?: PrismaTx,
  ): Promise<number>;
  reserveInventory(
    eventId: string,
    quantity: number,
    now: Date,
    tx?: PrismaTx,
  ): Promise<InventoryReservation>;
  releaseInventory(
    eventId: string,
    quantity: number,
    tx?: PrismaTx,
  ): Promise<number>;
}

/**
 * General admission inventory service backed by PostgreSQL atomic conditional updates.
 * Guarantees zero overselling under concurrent load and isolates inventory rules
 * so future ticket categories and assigned seating can plug in behind InventoryService.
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

  async reserveInventory(
    eventId: string,
    quantity: number,
    now: Date,
    tx?: PrismaTx,
  ): Promise<InventoryReservation> {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new ValidationError('Ticket quantity must be a positive integer');
    }

    const db = this.client(tx);
    const updated = await db.$queryRaw<
      Array<{
        id: string;
        price_minor: number;
        currency_code: string;
        seats_available: number;
      }>
    >`
      UPDATE events
      SET seats_available = seats_available - ${quantity},
          updated_at = NOW()
      WHERE id = ${eventId}::uuid
        AND archived_at IS NULL
        AND starts_at > ${now}
        AND seats_available >= ${quantity}
      RETURNING id, price_minor, currency_code, seats_available
    `;

    const reserved = updated[0];
    if (reserved) {
      return {
        eventId: reserved.id,
        priceMinor: reserved.price_minor,
        currencyCode: reserved.currency_code,
        seatsAvailableAfter: reserved.seats_available,
      };
    }

    // Diagnose exact failure reason without ever introducing a check-then-act race on success.
    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { archivedAt: true, startsAt: true, seatsAvailable: true },
    });

    if (!event || event.archivedAt !== null) {
      throw new NotFoundError('Event not found');
    }
    if (event.startsAt <= now) {
      throw new UnprocessableEntityError(
        'Cannot book tickets after event has started',
        'EVENT_ALREADY_STARTED',
      );
    }
    throw new InsufficientInventoryError(
      `Requested ${quantity} tickets, but only ${event.seatsAvailable} available`,
    );
  }

  async releaseInventory(
    eventId: string,
    quantity: number,
    tx?: PrismaTx,
  ): Promise<number> {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new ValidationError('Release quantity must be a positive integer');
    }

    const db = this.client(tx);
    const updated = await db.$queryRaw<Array<{ seats_available: number }>>`
      UPDATE events
      SET seats_available = seats_available + ${quantity},
          updated_at = NOW()
      WHERE id = ${eventId}::uuid
      RETURNING seats_available
    `;

    const row = updated[0];
    if (!row) {
      throw new NotFoundError('Event not found');
    }
    return row.seats_available;
  }
}
