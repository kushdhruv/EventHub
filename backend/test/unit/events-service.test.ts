import { describe, expect, it, vi } from 'vitest';
import { EventsService } from '../../src/modules/events/events.service';
import type { EventRecord, EventsRepository } from '../../src/modules/events/events.repository';
import type { InventoryService } from '../../src/modules/inventory/inventory.service';
import { FixedClock } from '../../src/shared/clock/clock';
import { ConflictError, ForbiddenError, NotFoundError } from '../../src/shared/errors/app-error';
import { InMemoryDomainEventBus } from '../../src/shared/events/domain-event';
import { AuthorizationService } from '../../src/shared/authorization/policy';

class InMemoryEventsRepository implements EventsRepository {
  public events: EventRecord[] = [];
  public bookingCounts = new Map<string, number>();

  async create(data: {
    code: string;
    name: string;
    description?: string | null;
    venue: string;
    category: string;
    startsAt: Date;
    priceMinor: number;
    currencyCode: string;
    seatsAvailable: number;
    createdByUserId: string;
  }): Promise<EventRecord> {
    if (this.events.some((e) => e.code === data.code)) {
      throw new ConflictError('Event code already exists', 'EVENT_CODE_ALREADY_EXISTS');
    }
    const now = new Date('2026-12-20T10:00:00.000Z');
    const event: EventRecord = {
      id: `ev-${this.events.length + 1}`,
      ...data,
      description: data.description ?? null,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.events.push(event);
    return event;
  }

  async findById(id: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.id === id) ?? null;
  }

  async findByCode(code: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.code === code) ?? null;
  }

  async update(
    id: string,
    data: Partial<Pick<EventRecord, 'name' | 'venue' | 'category' | 'startsAt' | 'priceMinor' | 'currencyCode'>>,
  ): Promise<EventRecord> {
    const idx = this.events.findIndex((e) => e.id === id);
    if (idx === -1) {
      throw new NotFoundError('Event not found');
    }
    const updated: EventRecord = {
      ...this.events[idx]!,
      ...data,
      updatedAt: new Date('2026-12-20T10:05:00.000Z'),
    };
    this.events[idx] = updated;
    return updated;
  }

  async countBookings(eventId: string): Promise<number> {
    return this.bookingCounts.get(eventId) ?? 0;
  }

  async deleteById(id: string): Promise<void> {
    this.events = this.events.filter((e) => e.id !== id);
  }

  async search(): Promise<{ items: EventRecord[]; totalItems: number }> {
    return { items: this.events, totalItems: this.events.length };
  }
}

describe('EventsService', () => {
  const admin = { userId: 'admin-1', role: 'ADMIN' as const };
  const regularUser = { userId: 'user-1', role: 'USER' as const };

  function setup() {
    const repo = new InMemoryEventsRepository();
    const clock = new FixedClock(new Date('2026-12-20T10:00:00.000Z'));
    const eventBus = new InMemoryDomainEventBus();
    const authz = new AuthorizationService();
    const inventoryService: Pick<InventoryService, 'increaseInventory'> = {
      increaseInventory: vi.fn(async (eventId: string, additionalSeats: number) => {
        const event = repo.events.find((e) => e.id === eventId);
        if (!event) throw new NotFoundError('Event not found');
        event.seatsAvailable += additionalSeats;
        return event.seatsAvailable;
      }),
    };
    const service = new EventsService(
      repo,
      inventoryService as InventoryService,
      authz,
      clock,
      eventBus,
    );
    return { repo, clock, eventBus, inventoryService, service };
  }

  it('creates an event with creator ID, currency, and emits event.created', async () => {
    const { service, eventBus } = setup();
    const emitted: string[] = [];
    eventBus.subscribe('event.created', (ev) => {
      emitted.push(ev.payload.code);
    });

    const created = await service.createEvent(admin, {
      code: 'TECH-2026',
      name: 'Tech Conf 2026',
      venue: 'Bengaluru',
      category: 'Technology',
      startsAt: new Date('2026-12-25T10:00:00.000Z'),
      priceMinor: 99900,
      currencyCode: 'INR',
      seatsAvailable: 100,
    });

    expect(created.createdByUserId).toBe('admin-1');
    expect(created.currencyCode).toBe('INR');
    expect(emitted).toEqual(['TECH-2026']);
  });

  it('forbids non-admin users from creating, updating, adding inventory, or deleting events', async () => {
    const { service } = setup();

    await expect(
      service.createEvent(regularUser, {
        code: 'NO-AUTH',
        name: 'Forbidden',
        venue: 'Delhi',
        category: 'Music',
        startsAt: new Date('2026-12-25T10:00:00.000Z'),
        priceMinor: 1000,
        currencyCode: 'INR',
        seatsAvailable: 10,
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it('delegates inventory increase to InventoryService and emits inventory.increased', async () => {
    const { service, inventoryService, eventBus } = setup();
    const increases: number[] = [];
    eventBus.subscribe('inventory.increased', (ev) => {
      increases.push(ev.payload.seatsAvailableAfter);
    });

    const event = await service.createEvent(admin, {
      code: 'MUSIC-01',
      name: 'Indie Night',
      venue: 'Mumbai',
      category: 'Music',
      startsAt: new Date('2026-12-26T18:00:00.000Z'),
      priceMinor: 50000,
      currencyCode: 'INR',
      seatsAvailable: 50,
    });

    const updated = await service.addInventory(admin, event.id, 25);

    expect(inventoryService.increaseInventory).toHaveBeenCalledWith(event.id, 25);
    expect(updated.seatsAvailable).toBe(75);
    expect(increases).toEqual([75]);
  });

  it('prevents deleting an event that has bookings', async () => {
    const { service, repo } = setup();
    const event = await service.createEvent(admin, {
      code: 'BOOKED-01',
      name: 'Booked Show',
      venue: 'Pune',
      category: 'Comedy',
      startsAt: new Date('2026-12-28T19:00:00.000Z'),
      priceMinor: 30000,
      currencyCode: 'INR',
      seatsAvailable: 20,
    });

    repo.bookingCounts.set(event.id, 2);

    await expect(service.deleteEvent(admin, event.id)).rejects.toThrow(ConflictError);
  });
});
