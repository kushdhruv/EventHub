import { describe, expect, it, vi } from 'vitest';
import { BookingLifecycle } from '../../src/modules/bookings/booking-lifecycle';
import { BookingsService } from '../../src/modules/bookings/bookings.service';
import type {
  BookingsRepository,
  BookingWithEventRecord,
} from '../../src/modules/bookings/bookings.repository';
import type { InventoryService } from '../../src/modules/inventory/inventory.service';
import { AuthorizationService } from '../../src/shared/authorization/policy';
import { FixedClock } from '../../src/shared/clock/clock';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';

describe('BookingsService (unit)', () => {
  it('coordinates inventory reservation, historical pricing, booking creation, and domain event', async () => {
    const clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    const eventBus = new InMemoryDomainEventBus();
    const emitted: string[] = [];
    eventBus.subscribe('booking.confirmed', (ev) => {
      emitted.push(`${ev.payload.bookingId}:${ev.payload.totalPriceMinor}`);
    });

    const inventoryService: Pick<
      InventoryService,
      'getAvailability' | 'increaseInventory' | 'reserveInventory' | 'releaseInventory'
    > = {
      getAvailability: vi.fn(),
      increaseInventory: vi.fn(),
      reserveInventory: vi.fn(async () => ({
        eventId: 'ev-1',
        priceMinor: 75000,
        currencyCode: 'INR',
        seatsAvailableAfter: 17,
      })),
      releaseInventory: vi.fn(),
    };

    const bookingsRepo: Pick<BookingsRepository, 'create'> = {
      create: vi.fn(async (data) => {
        const record: BookingWithEventRecord = {
          id: 'bk-1',
          referenceCode: 'EH-TEST01',
          categoryId: null,
          categoryName: null,
          seatLabels: [],
          ...data,
          cancelledAt: null,
          expiresAt: null,
          event: {
            id: 'ev-1',
            code: 'EV-1',
            name: 'Summit',
            venue: 'Bengaluru',
            category: 'Technology',
            startsAt: new Date('2026-12-25T10:00:00.000Z'),
          },
        };
        return record;
      }),
    };

    const runInTransaction = async <T>(fn: (tx: never) => Promise<T>): Promise<T> =>
      fn({} as never);

    const service = new BookingsService(
      bookingsRepo as BookingsRepository,
      inventoryService as InventoryService,
      new BookingLifecycle(),
      new AuthorizationService(),
      clock,
      eventBus,
      runInTransaction,
    );

    const result = await service.createBooking(
      { userId: 'usr-1', role: 'USER' },
      { eventId: 'ev-1', tickets: 3 },
    );

    expect(result.replayed).toBe(false);
    expect(result.booking.unitPriceMinor).toBe(75000);
    expect(result.booking.totalPriceMinor).toBe(225000);
    expect(result.booking.currencyCode).toBe('INR');
    expect(result.booking.status).toBe('CONFIRMED');
    expect(emitted).toEqual(['bk-1:225000']);
  });
});
