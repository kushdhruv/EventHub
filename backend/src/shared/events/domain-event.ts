export type DomainEventPayloadMap = {
  'event.created': {
    eventId: string;
    code: string;
    createdByUserId: string;
    seatsAvailable: number;
    currencyCode: string;
  };
  'event.updated': {
    eventId: string;
    updatedByUserId: string;
  };
  'inventory.increased': {
    eventId: string;
    addedSeats: number;
    seatsAvailableAfter: number;
    updatedByUserId: string;
  };
  'booking.reserved': {
    bookingId: string;
    eventId: string;
    userId: string;
    tickets: number;
    totalPriceMinor: number;
    currencyCode: string;
    expiresAt: Date;
  };
  'booking.confirmed': {
    bookingId: string;
    eventId: string;
    userId: string;
    tickets: number;
    totalPriceMinor: number;
    currencyCode: string;
  };
  'booking.cancelled': {
    bookingId: string;
    eventId: string;
    userId: string;
    restoredTickets: number;
  };
  'booking.expired': {
    bookingId: string;
    eventId: string;
    userId: string;
    restoredTickets: number;
  };
  'payment.initiated': {
    paymentId: string;
    bookingId: string;
    provider: string;
    amountMinor: number;
    currencyCode: string;
  };
  'payment.succeeded': {
    paymentId: string;
    bookingId: string;
    provider: string;
    providerReference: string | null;
    amountMinor: number;
    currencyCode: string;
  };
  'payment.failed': {
    paymentId: string;
    bookingId: string;
    provider: string;
    reason?: string;
  };
  'refund.initiated': {
    refundId: string;
    paymentId: string;
    bookingId: string;
    amountMinor: number;
    currencyCode: string;
  };
  'refund.succeeded': {
    refundId: string;
    paymentId: string;
    bookingId: string;
    amountMinor: number;
    currencyCode: string;
  };
  'refund.failed': {
    refundId: string;
    paymentId: string;
    bookingId: string;
    reason?: string;
  };
  'waitlist.promoted': {
    entryId: string;
    bookingId: string;
    bookingRef: string;
    eventId: string;
    userId: string;
    tickets: number;
  };
};

export type DomainEventType = keyof DomainEventPayloadMap;

export interface DomainEvent<T extends DomainEventType = DomainEventType> {
  eventId: string;
  type: T;
  occurredAt: Date;
  payload: DomainEventPayloadMap[T];
}

export type DomainEventHandler<T extends DomainEventType = DomainEventType> = (
  event: DomainEvent<T>,
) => Promise<void> | void;

export interface DomainEventPublisher {
  publish<T extends DomainEventType>(event: DomainEvent<T>): Promise<void>;
  subscribe?<T extends DomainEventType>(type: T, handler: DomainEventHandler<T>): void;
}

/**
 * In-process typed domain event bus.
 * Future stages can replace or decorate this with a transactional outbox publisher
 * without changing domain service contracts.
 */
export class InMemoryDomainEventBus implements DomainEventPublisher {
  private readonly handlers = new Map<
    DomainEventType,
    Array<DomainEventHandler<DomainEventType>>
  >();

  subscribe<T extends DomainEventType>(type: T, handler: DomainEventHandler<T>): void {
    const existing = this.handlers.get(type) ?? [];
    existing.push(handler as DomainEventHandler<DomainEventType>);
    this.handlers.set(type, existing);
  }

  async publish<T extends DomainEventType>(event: DomainEvent<T>): Promise<void> {
    const subscribers = this.handlers.get(event.type) ?? [];
    for (const handler of subscribers) {
      await handler(event);
    }
  }
}
