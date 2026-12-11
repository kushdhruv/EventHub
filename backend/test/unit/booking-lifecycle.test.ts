import { describe, expect, it } from 'vitest';
import { BookingLifecycle } from '../../src/modules/bookings/booking-lifecycle';
import {
  ConflictError,
  UnprocessableEntityError,
} from '../../src/shared/errors/app-error';

describe('BookingLifecycle', () => {
  const lifecycle = new BookingLifecycle();

  it('determines initial confirmed state and valid transitions', () => {
    expect(lifecycle.initialStatus()).toBe('CONFIRMED');
    expect(lifecycle.canTransition('CONFIRMED', 'CANCELLED')).toBe(true);
    expect(lifecycle.canTransition('CANCELLED', 'CONFIRMED')).toBe(false);
    expect(lifecycle.canTransition('CANCELLED', 'CANCELLED')).toBe(false);
  });

  it('allows cancellation of CONFIRMED booking strictly before event start', () => {
    const startsAt = new Date('2026-12-25T10:00:00.000Z');
    const nowBefore = new Date('2026-12-25T09:59:59.000Z');

    expect(() =>
      lifecycle.assertCancellable({
        status: 'CONFIRMED',
        eventStartsAt: startsAt,
        now: nowBefore,
      }),
    ).not.toThrow();
  });

  it('rejects cancellation of already CANCELLED booking or after event start', () => {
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
        status: 'CONFIRMED',
        eventStartsAt: startsAt,
        now: new Date('2026-12-25T10:00:00.000Z'),
      }),
    ).toThrow(UnprocessableEntityError);
  });
});
