import { describe, expect, it } from 'vitest';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';

describe('DomainEventBus', () => {
  it('publishes typed domain events to subscribed handlers', async () => {
    const bus = new InMemoryDomainEventBus();
    const received: string[] = [];

    bus.subscribe('booking.confirmed', async (event) => {
      received.push(`${event.type}:${event.payload.bookingId}`);
    });

    await bus.publish({
      eventId: 'evt-1',
      type: 'booking.confirmed',
      occurredAt: new Date('2026-12-20T10:00:00.000Z'),
      payload: {
        bookingId: 'bk-1',
        eventId: 'ev-1',
        userId: 'usr-1',
        tickets: 2,
        totalPriceMinor: 20000,
        currencyCode: 'INR',
      },
    });

    expect(received).toEqual(['booking.confirmed:bk-1']);
  });
});
