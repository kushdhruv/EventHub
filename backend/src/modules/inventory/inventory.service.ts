import type { Prisma, PrismaClient } from '@prisma/client';
import {
  ConflictError,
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

export interface CategoryReservation {
  categoryId: string;
  categoryName: string;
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
  reserveCategoryInventory?(
    eventId: string,
    categoryId: string,
    quantity: number,
    now: Date,
    tx?: PrismaTx,
  ): Promise<CategoryReservation>;
  releaseCategoryInventory?(
    eventId: string,
    categoryId: string,
    quantity: number,
    tx?: PrismaTx,
  ): Promise<void>;
  reserveAssignedSeats?(
    eventId: string,
    seatIds: string[],
    bookingId: string,
    targetStatus: 'RESERVED' | 'BOOKED',
    categoryId?: string | null,
    tx?: PrismaTx,
  ): Promise<string[]>;
  releaseAssignedSeats?(bookingId: string, tx?: PrismaTx): Promise<void>;
  markAssignedSeatsBooked?(bookingId: string, tx?: PrismaTx): Promise<void>;
}

/**
 * General admission & tiered/seat-backed inventory service using PostgreSQL
 * atomic conditional updates so concurrent reservations never oversell or double-book.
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

  async reserveCategoryInventory(
    eventId: string,
    categoryId: string,
    quantity: number,
    now: Date,
    tx?: PrismaTx,
  ): Promise<CategoryReservation> {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new ValidationError('Ticket quantity must be a positive integer');
    }

    const db = this.client(tx);
    const catUpdated = await db.$queryRaw<
      Array<{
        id: string;
        name: string;
        price_minor: number;
        currency_code: string;
        seats_available: number;
      }>
    >`
      UPDATE ticket_categories
      SET seats_available = seats_available - ${quantity},
          updated_at = NOW()
      WHERE id = ${categoryId}::uuid
        AND event_id = ${eventId}::uuid
        AND seats_available >= ${quantity}
      RETURNING id, name, price_minor, currency_code, seats_available
    `;

    const category = catUpdated[0];
    if (!category) {
      const existingCategory = await db.ticketCategory.findFirst({
        where: { id: categoryId, eventId },
        select: { seatsAvailable: true },
      });
      if (!existingCategory) {
        throw new NotFoundError('Ticket category not found for this event');
      }
      throw new InsufficientInventoryError(
        `Requested ${quantity} tickets in this tier, but only ${existingCategory.seatsAvailable} available`,
      );
    }

    const eventUpdated = await db.$queryRaw<Array<{ id: string }>>`
      UPDATE events
      SET seats_available = seats_available - ${quantity},
          updated_at = NOW()
      WHERE id = ${eventId}::uuid
        AND archived_at IS NULL
        AND starts_at > ${now}
        AND seats_available >= ${quantity}
      RETURNING id
    `;

    if (eventUpdated.length === 0) {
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

    return {
      categoryId: category.id,
      categoryName: category.name,
      priceMinor: category.price_minor,
      currencyCode: category.currency_code,
      seatsAvailableAfter: category.seats_available,
    };
  }

  async releaseCategoryInventory(
    eventId: string,
    categoryId: string,
    quantity: number,
    tx?: PrismaTx,
  ): Promise<void> {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new ValidationError('Release quantity must be a positive integer');
    }
    const db = this.client(tx);
    await db.$queryRaw`
      UPDATE ticket_categories
      SET seats_available = LEAST(capacity, seats_available + ${quantity}),
          updated_at = NOW()
      WHERE id = ${categoryId}::uuid
        AND event_id = ${eventId}::uuid
    `;
  }

  async reserveAssignedSeats(
    eventId: string,
    seatIds: string[],
    bookingId: string,
    targetStatus: 'RESERVED' | 'BOOKED',
    categoryId?: string | null,
    tx?: PrismaTx,
  ): Promise<string[]> {
    const db = this.client(tx);
    const updated = await db.$queryRaw<
      Array<{ seat_code: string; category_id: string | null }>
    >`
      UPDATE event_seats
      SET status = ${targetStatus}::"SeatStatus",
          booking_id = ${bookingId}::uuid,
          updated_at = NOW()
      WHERE event_id = ${eventId}::uuid
        AND id = ANY(${seatIds}::uuid[])
        AND status = 'AVAILABLE'::"SeatStatus"
      RETURNING seat_code, category_id
    `;

    if (updated.length !== seatIds.length) {
      throw new ConflictError(
        'One or more selected seats are no longer available',
        'SEATS_UNAVAILABLE',
      );
    }

    if (categoryId) {
      const mismatch = updated.some(
        (s) => s.category_id !== null && s.category_id !== categoryId,
      );
      if (mismatch) {
        throw new ValidationError(
          'Selected seat does not belong to the chosen ticket tier',
        );
      }
    }

    return updated.map((s) => s.seat_code).sort();
  }

  async releaseAssignedSeats(bookingId: string, tx?: PrismaTx): Promise<void> {
    const db = this.client(tx);
    await db.$queryRaw`
      UPDATE event_seats
      SET status = 'AVAILABLE'::"SeatStatus",
          booking_id = NULL,
          updated_at = NOW()
      WHERE booking_id = ${bookingId}::uuid
    `;
  }

  async markAssignedSeatsBooked(bookingId: string, tx?: PrismaTx): Promise<void> {
    const db = this.client(tx);
    await db.$queryRaw`
      UPDATE event_seats
      SET status = 'BOOKED'::"SeatStatus",
          updated_at = NOW()
      WHERE booking_id = ${bookingId}::uuid
        AND status = 'RESERVED'::"SeatStatus"
    `;
  }
}
