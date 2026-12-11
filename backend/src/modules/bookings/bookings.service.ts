import { createHash, randomUUID } from 'node:crypto';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import {
  ConflictError,
  NotFoundError,
} from '../../shared/errors/app-error';
import type { DomainEventPublisher } from '../../shared/events/domain-event';
import { Money } from '../../shared/money/money';
import type {
  InventoryService,
  PrismaTx,
} from '../inventory/inventory.service';
import type { BookingLifecycle } from './booking-lifecycle';
import {
  isUniqueConstraintError,
  type BookingsRepository,
  type BookingWithEventRecord,
} from './bookings.repository';
import type { CreateBookingInput } from './bookings.schemas';

export type TransactionRunner = <T>(
  fn: (tx: PrismaTx) => Promise<T>,
) => Promise<T>;

export interface CreateBookingResult {
  booking: BookingWithEventRecord;
  replayed: boolean;
}

function fingerprintBookingRequest(input: CreateBookingInput): string {
  return createHash('sha256')
    .update(JSON.stringify({ eventId: input.eventId, tickets: input.tickets }))
    .digest('hex');
}

export class BookingsService {
  constructor(
    private readonly bookingsRepository: BookingsRepository,
    private readonly inventoryService: InventoryService,
    private readonly lifecycle: BookingLifecycle,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
    private readonly eventBus: DomainEventPublisher,
    private readonly runInTransaction: TransactionRunner,
  ) {}

  async createBooking(
    subject: AuthSubject,
    input: CreateBookingInput,
    idempotencyKey?: string,
  ): Promise<CreateBookingResult> {
    this.authz.assertCan(subject, 'event:book');

    const fingerprint = fingerprintBookingRequest(input);

    if (idempotencyKey !== undefined) {
      const existing = await this.bookingsRepository.findIdempotencyRecord(
        subject.userId,
        idempotencyKey,
      );
      if (existing) {
        return this.resolveExistingIdempotency(existing, fingerprint);
      }
    }

    const now = this.clock.now();

    let booking: BookingWithEventRecord;
    try {
      booking = await this.runInTransaction(async (tx) => {
        let idemRecordId: string | undefined;
        if (idempotencyKey !== undefined) {
          const idemRecord = await this.bookingsRepository.createIdempotencyRecord(
            {
              key: idempotencyKey,
              userId: subject.userId,
              requestFingerprint: fingerprint,
              operationStatus: 'IN_PROGRESS',
            },
            tx,
          );
          idemRecordId = idemRecord.id;
        }

        const reserved = await this.inventoryService.reserveInventory(
          input.eventId,
          input.tickets,
          now,
          tx,
        );

        const unitMoney = Money.ofMinor(reserved.priceMinor, reserved.currencyCode);
        const totalMoney = unitMoney.multiply(input.tickets);

        const created = await this.bookingsRepository.create(
          {
            userId: subject.userId,
            eventId: input.eventId,
            tickets: input.tickets,
            unitPriceMinor: unitMoney.amountMinor,
            totalPriceMinor: totalMoney.amountMinor,
            currencyCode: unitMoney.currencyCode,
            bookedAt: now,
            status: this.lifecycle.initialStatus(),
          },
          tx,
        );

        if (idemRecordId !== undefined) {
          await this.bookingsRepository.completeIdempotencyRecord(
            idemRecordId,
            created.id,
            tx,
          );
        }

        return created;
      });
    } catch (error) {
      if (idempotencyKey !== undefined && isUniqueConstraintError(error)) {
        const existing = await this.bookingsRepository.findIdempotencyRecord(
          subject.userId,
          idempotencyKey,
        );
        if (existing) {
          return this.resolveExistingIdempotency(existing, fingerprint);
        }
      }
      throw error;
    }

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'booking.confirmed',
      occurredAt: this.clock.now(),
      payload: {
        bookingId: booking.id,
        eventId: booking.eventId,
        userId: booking.userId,
        tickets: booking.tickets,
        totalPriceMinor: booking.totalPriceMinor,
        currencyCode: booking.currencyCode,
      },
    });

    return { booking, replayed: false };
  }

  private async resolveExistingIdempotency(
    existing: { requestFingerprint: string; bookingId: string | null },
    fingerprint: string,
  ): Promise<CreateBookingResult> {
    if (existing.requestFingerprint !== fingerprint) {
      throw new ConflictError(
        'Idempotency key reused with different request parameters',
        'IDEMPOTENCY_KEY_MISMATCH',
      );
    }
    if (!existing.bookingId) {
      throw new ConflictError(
        'A booking request with this Idempotency-Key is currently in progress',
        'IDEMPOTENCY_IN_PROGRESS',
      );
    }
    const booking = await this.bookingsRepository.findByIdWithEvent(
      existing.bookingId,
    );
    if (!booking) {
      throw new NotFoundError('Booking not found for idempotency record');
    }
    return { booking, replayed: true };
  }

  async listUserBookings(
    subject: AuthSubject,
  ): Promise<BookingWithEventRecord[]> {
    return this.bookingsRepository.findByUserId(subject.userId);
  }

  async getBookingById(
    subject: AuthSubject,
    bookingId: string,
  ): Promise<BookingWithEventRecord> {
    const booking = await this.bookingsRepository.findByIdWithEvent(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    this.authz.assertCan(subject, 'booking:read', {
      ownerUserId: booking.userId,
    });
    return booking;
  }

  async cancelBooking(
    subject: AuthSubject,
    bookingId: string,
  ): Promise<BookingWithEventRecord> {
    const now = this.clock.now();

    const cancelled = await this.runInTransaction(async (tx) => {
      const booking = await this.bookingsRepository.findByIdWithEvent(
        bookingId,
        tx,
      );
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }

      this.authz.assertCan(subject, 'booking:cancel', {
        ownerUserId: booking.userId,
      });

      this.lifecycle.assertCancellable({
        status: booking.status,
        eventStartsAt: booking.event.startsAt,
        now,
      });

      // Atomic conditional state transition guarantees inventory is restored at most once.
      const updated = await this.bookingsRepository.markCancelledIfConfirmed(
        bookingId,
        now,
        tx,
      );
      if (!updated) {
        throw new ConflictError(
          'Booking is already cancelled',
          'BOOKING_ALREADY_CANCELLED',
        );
      }

      await this.inventoryService.releaseInventory(
        booking.eventId,
        booking.tickets,
        tx,
      );

      return updated;
    });

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'booking.cancelled',
      occurredAt: this.clock.now(),
      payload: {
        bookingId: cancelled.id,
        eventId: cancelled.eventId,
        userId: cancelled.userId,
        restoredTickets: cancelled.tickets,
      },
    });

    return cancelled;
  }
}
