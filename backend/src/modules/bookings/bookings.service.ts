import { createHash, randomUUID } from 'node:crypto';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/app-error';
import type { DomainEventPublisher } from '../../shared/events/domain-event';
import type { OutboxRepository } from '../../shared/events/outbox.repository';
import { Money } from '../../shared/money/money';
import type {
  InventoryService,
  PrismaTx,
} from '../inventory/inventory.service';
import type { BookingTicketingPort } from '../ticketing/ticketing.service';
import type { WaitlistPromoterPort } from '../waitlist/waitlist.service';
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

type AllocationMode = 'INSTANT' | 'RESERVE';

function fingerprintBookingRequest(
  input: CreateBookingInput,
  mode: AllocationMode,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        eventId: input.eventId,
        tickets: input.tickets,
        categoryId: input.categoryId ?? null,
        seatIds: input.seatIds ? [...input.seatIds].sort() : null,
        mode,
      }),
    )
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
    private readonly reservationTtlSeconds = 900,
    private readonly ticketingPort?: BookingTicketingPort,
    private readonly outboxRepository?: OutboxRepository,
    private readonly waitlistPromoter?: WaitlistPromoterPort,
  ) {}

  async createBooking(
    subject: AuthSubject,
    input: CreateBookingInput,
    idempotencyKey?: string,
  ): Promise<CreateBookingResult> {
    return this.allocateBooking(subject, input, 'INSTANT', idempotencyKey);
  }

  async createReservation(
    subject: AuthSubject,
    input: CreateBookingInput,
    idempotencyKey?: string,
  ): Promise<CreateBookingResult> {
    return this.allocateBooking(subject, input, 'RESERVE', idempotencyKey);
  }

  private async allocateBooking(
    subject: AuthSubject,
    input: CreateBookingInput,
    mode: AllocationMode,
    idempotencyKey?: string,
  ): Promise<CreateBookingResult> {
    this.authz.assertCan(subject, 'event:book');

    if (input.seatIds) {
      const uniqueSeatIds = new Set(input.seatIds);
      if (uniqueSeatIds.size !== input.seatIds.length) {
        throw new ValidationError('Duplicate seats selected');
      }
      if (input.seatIds.length !== input.tickets) {
        throw new ValidationError(
          `Selected ${input.seatIds.length} seat(s) for ${input.tickets} ticket(s); counts must match`,
        );
      }
    }

    const fingerprint = fingerprintBookingRequest(input, mode);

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
    const expiresAt =
      mode === 'RESERVE'
        ? new Date(now.getTime() + this.reservationTtlSeconds * 1000)
        : null;
    const status =
      mode === 'RESERVE'
        ? this.lifecycle.initialReservationStatus()
        : this.lifecycle.initialStatus();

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

        let unitPriceMinor: number;
        let currencyCode: string;
        let resolvedCategoryName: string | null = null;

        if (input.categoryId && this.inventoryService.reserveCategoryInventory) {
          const cat = await this.inventoryService.reserveCategoryInventory(
            input.eventId,
            input.categoryId,
            input.tickets,
            now,
            tx,
          );
          unitPriceMinor = cat.priceMinor;
          currencyCode = cat.currencyCode;
          resolvedCategoryName = cat.categoryName;
        } else {
          const reserved = await this.inventoryService.reserveInventory(
            input.eventId,
            input.tickets,
            now,
            tx,
          );
          unitPriceMinor = reserved.priceMinor;
          currencyCode = reserved.currencyCode;
        }

        const unitMoney = Money.ofMinor(unitPriceMinor, currencyCode);
        const totalMoney = unitMoney.multiply(input.tickets);

        let created = await this.bookingsRepository.create(
          {
            userId: subject.userId,
            eventId: input.eventId,
            categoryId: input.categoryId ?? null,
            categoryName: resolvedCategoryName,
            tickets: input.tickets,
            unitPriceMinor: unitMoney.amountMinor,
            totalPriceMinor: totalMoney.amountMinor,
            currencyCode: unitMoney.currencyCode,
            bookedAt: now,
            status,
            expiresAt,
          },
          tx,
        );

        if (input.seatIds && this.inventoryService.reserveAssignedSeats) {
          const seatLabels = await this.inventoryService.reserveAssignedSeats(
            input.eventId,
            input.seatIds,
            created.id,
            mode === 'RESERVE' ? 'RESERVED' : 'BOOKED',
            input.categoryId ?? null,
            tx,
          );
          if (this.bookingsRepository.setSeatLabels) {
            created = await this.bookingsRepository.setSeatLabels(
              created.id,
              seatLabels,
              tx,
            );
          }
        }

        if (idemRecordId !== undefined) {
          await this.bookingsRepository.completeIdempotencyRecord(
            idemRecordId,
            created.id,
            tx,
          );
        }

        if (mode === 'INSTANT') {
          if (this.ticketingPort) {
            await this.ticketingPort.issueTicketsForBooking(
              {
                bookingId: created.id,
                eventId: created.eventId,
                userId: created.userId,
                tickets: created.tickets,
              },
              tx,
            );
          }
          if (this.outboxRepository) {
            await this.outboxRepository.enqueue(
              {
                eventType: 'booking.confirmed',
                aggregateType: 'Booking',
                aggregateId: created.id,
                payload: {
                  bookingId: created.id,
                  bookingRef: created.referenceCode,
                  eventId: created.eventId,
                  userId: created.userId,
                  tickets: created.tickets,
                  totalPriceMinor: created.totalPriceMinor,
                  currencyCode: created.currencyCode,
                },
              },
              tx,
            );
          }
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

    if (mode === 'RESERVE' && booking.expiresAt) {
      await this.eventBus.publish({
        eventId: randomUUID(),
        type: 'booking.reserved',
        occurredAt: this.clock.now(),
        payload: {
          bookingId: booking.id,
          eventId: booking.eventId,
          userId: booking.userId,
          tickets: booking.tickets,
          totalPriceMinor: booking.totalPriceMinor,
          currencyCode: booking.currencyCode,
          expiresAt: booking.expiresAt,
        },
      });
    } else {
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
    }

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
          'Booking is already cancelled or expired',
          'BOOKING_ALREADY_CANCELLED',
        );
      }

      await this.inventoryService.releaseInventory(
        booking.eventId,
        booking.tickets,
        tx,
      );

      if (
        booking.categoryId &&
        this.inventoryService.releaseCategoryInventory
      ) {
        await this.inventoryService.releaseCategoryInventory(
          booking.eventId,
          booking.categoryId,
          booking.tickets,
          tx,
        );
      }

      if (this.inventoryService.releaseAssignedSeats) {
        await this.inventoryService.releaseAssignedSeats(bookingId, tx);
      }

      if (this.ticketingPort) {
        await this.ticketingPort.cancelTicketsForBooking(bookingId, now, tx);
      }

      if (this.outboxRepository) {
        await this.outboxRepository.enqueue(
          {
            eventType: 'booking.cancelled',
            aggregateType: 'Booking',
            aggregateId: updated.id,
            payload: {
              bookingId: updated.id,
              bookingRef: updated.referenceCode,
              eventId: updated.eventId,
              userId: updated.userId,
              restoredTickets: updated.tickets,
            },
          },
          tx,
        );
      }

      return updated;
    });

    if (this.waitlistPromoter) {
      await this.waitlistPromoter.promoteAfterRelease(cancelled.eventId);
    }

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
