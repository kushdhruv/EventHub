import { describe, expect, it } from 'vitest';
import { BookingLifecycle } from '../../src/modules/bookings/booking-lifecycle';
import {
  ConflictError,
  UnprocessableEntityError,
} from '../../src/shared/errors/app-error';

describe('BookingLifecycle', () => {
  const lifecycle = new BookingLifecycle();

  it('supports Stage 1 confirmed default and Stage 2 reservation/payment transitions', () => {
    expect(lifecycle.initialStatus()).toBe('CONFIRMED');
    expect(lifecycle.initialReservationStatus()).toBe('RESERVED');

    expect(lifecycle.canTransition('RESERVED', 'PENDING_PAYMENT')).toBe(true);
    expect(lifecycle.canTransition('RESERVED', 'CONFIRMED')).toBe(true);
    expect(lifecycle.canTransition('RESERVED', 'CANCELLED')).toBe(true);
    expect(lifecycle.canTransition('RESERVED', 'EXPIRED')).toBe(true);

    expect(lifecycle.canTransition('PENDING_PAYMENT', 'CONFIRMED')).toBe(true);
    expect(lifecycle.canTransition('PENDING_PAYMENT', 'CANCELLED')).toBe(true);
    expect(lifecycle.canTransition('PENDING_PAYMENT', 'EXPIRED')).toBe(true);

    expect(lifecycle.canTransition('CONFIRMED', 'CANCELLED')).toBe(true);
    expect(lifecycle.canTransition('CONFIRMED', 'EXPIRED')).toBe(false);
    expect(lifecycle.canTransition('CANCELLED', 'CONFIRMED')).toBe(false);
    expect(lifecycle.canTransition('EXPIRED', 'CONFIRMED')).toBe(false);
  });

  it('allows cancellation of CONFIRMED, RESERVED, or PENDING_PAYMENT booking strictly before event start', () => {
    const startsAt = new Date('2026-12-25T10:00:00.000Z');
    const nowBefore = new Date('2026-12-25T09:59:59.000Z');

    for (const status of ['CONFIRMED', 'RESERVED', 'PENDING_PAYMENT'] as const) {
      expect(() =>
        lifecycle.assertCancellable({
          status,
          eventStartsAt: startsAt,
          now: nowBefore,
        }),
      ).not.toThrow();
    }
  });

  it('rejects cancellation of CANCELLED, EXPIRED, or post-start bookings', () => {
    const startsAt = new Date('2026-12-25T10:00:00.000Z');

    expect(() =>
      lifecycle.assertCancellable({
        status: 'CANCELLED',
        eventStartsAt: startsAt,
        now: new Date('2026-12-24T10:00:00.000Z'),
      }),
    ).toThrow(ConflictError);

    expect(() =>
      lifecycle.assertCancellable({
        status: 'EXPIRED',
        eventStartsAt: startsAt,
        now: new Date('2026-12-24T10:00:00.000Z'),
      }),
    ).toThrow(ConflictError);

    expect(() =>
      lifecycle.assertCancellable({
        status: 'CONFIRMED',
        eventStartsAt: startsAt,
        now: new Date('2026-12-25T10:00:00.000Z'),
      }),
    ).toThrow(UnprocessableEntityError);
  });

  it('validates payable reservations and rejects expired or already confirmed ones', () => {
    const now = new Date('2026-12-20T10:00:00.000Z');
    const futureExpiry = new Date('2026-12-20T10:15:00.000Z');
    const pastExpiry = new Date('2026-12-20T10:00:00.000Z');

    expect(() =>
      lifecycle.assertPayable({
        status: 'RESERVED',
        expiresAt: futureExpiry,
        now,
      }),
    ).not.toThrow();

    expect(() =>
      lifecycle.assertPayable({
        status: 'PENDING_PAYMENT',
        expiresAt: futureExpiry,
        now,
      }),
    ).not.toThrow();

    expect(() =>
      lifecycle.assertPayable({
        status: 'RESERVED',
        expiresAt: pastExpiry,
        now,
      }),
    ).toThrow(UnprocessableEntityError);

    expect(() =>
      lifecycle.assertPayable({
        status: 'CONFIRMED',
        expiresAt: futureExpiry,
        now,
      }),
    ).toThrow(ConflictError);
  });
});
