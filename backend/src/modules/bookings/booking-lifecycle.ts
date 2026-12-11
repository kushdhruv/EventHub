import type { BookingStatus } from '@prisma/client';
import {
  ConflictError,
  UnprocessableEntityError,
} from '../../shared/errors/app-error';

const ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  RESERVED: ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'EXPIRED'],
  PENDING_PAYMENT: ['CONFIRMED', 'CANCELLED', 'EXPIRED'],
  CONFIRMED: ['CANCELLED'],
  CANCELLED: [],
  EXPIRED: [],
};

/**
 * Centralized booking state machine governing Stage 1 instant confirmations
 * and Stage 2 reservation / payment / expiry transitions.
 */
export class BookingLifecycle {
  initialStatus(): BookingStatus {
    return 'CONFIRMED';
  }

  initialReservationStatus(): BookingStatus {
    return 'RESERVED';
  }

  canTransition(from: BookingStatus, to: BookingStatus): boolean {
    return ALLOWED_TRANSITIONS[from].includes(to);
  }

  assertPayable(params: {
    status: BookingStatus;
    expiresAt: Date | null;
    now: Date;
  }): void {
    if (params.status === 'EXPIRED') {
      throw new UnprocessableEntityError(
        'Reservation has expired',
        'RESERVATION_EXPIRED',
      );
    }
    if (!this.canTransition(params.status, 'CONFIRMED')) {
      throw new ConflictError(
        `Cannot pay for booking in status ${params.status}`,
        'INVALID_BOOKING_TRANSITION',
      );
    }
    if (params.expiresAt !== null && params.expiresAt <= params.now) {
      throw new UnprocessableEntityError(
        'Reservation has expired',
        'RESERVATION_EXPIRED',
      );
    }
  }

  assertCancellable(params: {
    status: BookingStatus;
    eventStartsAt: Date;
    now: Date;
  }): void {
    if (params.status === 'CANCELLED') {
      throw new ConflictError(
        'Booking is already cancelled',
        'BOOKING_ALREADY_CANCELLED',
      );
    }

    if (params.status === 'EXPIRED') {
      throw new ConflictError(
        'Expired reservation cannot be cancelled',
        'BOOKING_EXPIRED',
      );
    }

    if (!this.canTransition(params.status, 'CANCELLED')) {
      throw new ConflictError(
        `Cannot cancel booking in status ${params.status}`,
        'INVALID_BOOKING_TRANSITION',
      );
    }

    if (params.eventStartsAt <= params.now) {
      throw new UnprocessableEntityError(
        'Cannot cancel booking after event has started',
        'EVENT_ALREADY_STARTED',
      );
    }
  }
}
