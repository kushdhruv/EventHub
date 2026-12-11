import type { BookingStatus } from '@prisma/client';
import {
  ConflictError,
  UnprocessableEntityError,
} from '../../shared/errors/app-error';

const ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  CONFIRMED: ['CANCELLED'],
  CANCELLED: [],
};

/**
 * Centralized booking state machine.
 * Future stages can add RESERVED, PENDING_PAYMENT, and EXPIRED transitions here
 * without spreading status conditionals across controllers or UI components.
 */
export class BookingLifecycle {
  initialStatus(): BookingStatus {
    return 'CONFIRMED';
  }

  canTransition(from: BookingStatus, to: BookingStatus): boolean {
    return ALLOWED_TRANSITIONS[from].includes(to);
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
