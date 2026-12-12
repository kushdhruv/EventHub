import { randomUUID } from 'node:crypto';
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
import type { CurrencyService } from '../../shared/money/currency.service';
import { Money } from '../../shared/money/money';
import type { InventoryService } from '../inventory/inventory.service';
import type { WaitlistPromoterPort } from '../waitlist/waitlist.service';
import type {
  EventRecord,
  EventsRepository,
  UpdateEventData,
} from './events.repository';
import type {
  CreateEventInput,
  SearchEventsQuery,
  UpdateEventInput,
} from './events.schemas';

export type EnrichedEventRecord = EventRecord & {
  displayPriceMinor?: number;
  displayCurrencyCode?: string;
};

export interface PaginatedEvents {
  items: EnrichedEventRecord[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export class EventsService {
  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly inventoryService: InventoryService,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
    private readonly eventBus: DomainEventPublisher,
    private readonly waitlistPromoter?: WaitlistPromoterPort,
    private readonly currencyService?: CurrencyService,
  ) {}

  async createEvent(
    subject: AuthSubject,
    input: CreateEventInput,
  ): Promise<EventRecord> {
    this.authz.assertCan(subject, 'event:manage');

    const normalizedCode = input.code.trim().toUpperCase();
    const money = Money.ofMinor(input.priceMinor, input.currencyCode);

    const existing = await this.eventsRepository.findByCode(normalizedCode);
    if (existing) {
      throw new ConflictError(
        'Event code already exists',
        'EVENT_CODE_ALREADY_EXISTS',
      );
    }

    const created = await this.eventsRepository.create({
      code: normalizedCode,
      name: input.name.trim(),
      description: input.description ? input.description.trim() : null,
      venue: input.venue.trim(),
      category: input.category.trim(),
      startsAt: input.startsAt,
      priceMinor: money.amountMinor,
      currencyCode: money.currencyCode,
      seatsAvailable: input.seatsAvailable,
      createdByUserId: subject.userId,
    });

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'event.created',
      occurredAt: this.clock.now(),
      payload: {
        eventId: created.id,
        code: created.code,
        createdByUserId: created.createdByUserId,
        seatsAvailable: created.seatsAvailable,
        currencyCode: created.currencyCode,
      },
    });

    return created;
  }

  async getEventById(subject: AuthSubject, eventId: string): Promise<EventRecord> {
    this.authz.assertCan(subject, 'event:read');
    const event = await this.eventsRepository.findById(eventId);
    if (!event) {
      throw new NotFoundError('Event not found');
    }
    return event;
  }

  async searchEvents(
    subject: AuthSubject,
    query: SearchEventsQuery,
  ): Promise<PaginatedEvents> {
    this.authz.assertCan(subject, 'event:read');

    if (
      query.minPriceMinor !== undefined &&
      query.maxPriceMinor !== undefined &&
      query.minPriceMinor > query.maxPriceMinor
    ) {
      throw new ValidationError(
        'minPriceMinor cannot exceed maxPriceMinor',
      );
    }

    if (
      query.startsFrom !== undefined &&
      query.startsTo !== undefined &&
      query.startsFrom > query.startsTo
    ) {
      throw new ValidationError('startsFrom cannot be after startsTo');
    }

    const { items, totalItems } = await this.eventsRepository.search({
      ...(query.q !== undefined ? { q: query.q } : {}),
      ...(query.name !== undefined ? { name: query.name } : {}),
      ...(query.venue !== undefined ? { venue: query.venue } : {}),
      ...(query.category !== undefined ? { category: query.category } : {}),
      ...(query.startsFrom !== undefined ? { startsFrom: query.startsFrom } : {}),
      ...(query.startsTo !== undefined ? { startsTo: query.startsTo } : {}),
      ...(query.minPriceMinor !== undefined
        ? { minPriceMinor: query.minPriceMinor }
        : {}),
      ...(query.maxPriceMinor !== undefined
        ? { maxPriceMinor: query.maxPriceMinor }
        : {}),
      includePast: query.includePast === 'true',
      now: this.clock.now(),
      page: query.page,
      limit: query.limit,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    });

    const enrichedItems: EnrichedEventRecord[] =
      query.displayCurrency && this.currencyService
        ? items.map((item) => {
            const converted = this.currencyService!.convertMinor(
              item.priceMinor,
              item.currencyCode,
              query.displayCurrency!,
            );
            return {
              ...item,
              displayPriceMinor: converted.amountMinor,
              displayCurrencyCode: converted.currencyCode,
            };
          })
        : items;

    return {
      items: enrichedItems,
      pagination: {
        page: query.page,
        limit: query.limit,
        totalItems,
        totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / query.limit),
      },
    };
  }

  async updateEvent(
    subject: AuthSubject,
    eventId: string,
    input: UpdateEventInput,
  ): Promise<EventRecord> {
    this.authz.assertCan(subject, 'event:manage');

    const existing = await this.eventsRepository.findById(eventId);
    if (!existing) {
      throw new NotFoundError('Event not found');
    }

    const nextCurrency = input.currencyCode ?? existing.currencyCode;
    const nextPriceMinor = input.priceMinor ?? existing.priceMinor;
    const validatedMoney = Money.ofMinor(nextPriceMinor, nextCurrency);

    const patch: UpdateEventData = {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined
        ? { description: input.description ? input.description.trim() : null }
        : {}),
      ...(input.venue !== undefined ? { venue: input.venue.trim() } : {}),
      ...(input.category !== undefined ? { category: input.category.trim() } : {}),
      ...(input.startsAt !== undefined ? { startsAt: input.startsAt } : {}),
      ...(input.priceMinor !== undefined
        ? { priceMinor: validatedMoney.amountMinor }
        : {}),
      ...(input.currencyCode !== undefined
        ? { currencyCode: validatedMoney.currencyCode }
        : {}),
    };

    const updated = await this.eventsRepository.update(eventId, patch);

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'event.updated',
      occurredAt: this.clock.now(),
      payload: {
        eventId: updated.id,
        updatedByUserId: subject.userId,
      },
    });

    return updated;
  }

  async addInventory(
    subject: AuthSubject,
    eventId: string,
    additionalSeats: number,
  ): Promise<EventRecord> {
    this.authz.assertCan(subject, 'event:manage');

    const seatsAvailableAfter = await this.inventoryService.increaseInventory(
      eventId,
      additionalSeats,
    );

    const updated = await this.eventsRepository.findById(eventId);
    if (!updated) {
      throw new NotFoundError('Event not found');
    }

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'inventory.increased',
      occurredAt: this.clock.now(),
      payload: {
        eventId: updated.id,
        addedSeats: additionalSeats,
        seatsAvailableAfter,
        updatedByUserId: subject.userId,
      },
    });

    if (this.waitlistPromoter) {
      await this.waitlistPromoter.promoteAfterRelease(updated.id);
    }

    return updated;
  }

  async deleteEvent(subject: AuthSubject, eventId: string): Promise<void> {
    this.authz.assertCan(subject, 'event:manage');

    const existing = await this.eventsRepository.findById(eventId);
    if (!existing) {
      throw new NotFoundError('Event not found');
    }

    const bookingCount = await this.eventsRepository.countBookings(eventId);
    if (bookingCount > 0) {
      throw new ConflictError(
        'Cannot delete an event with existing booking history',
        'EVENT_HAS_BOOKINGS',
      );
    }

    await this.eventsRepository.deleteById(eventId);
  }
}
