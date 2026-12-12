import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import {
  ConflictError,
  NotFoundError,
} from '../../shared/errors/app-error';
import { Money } from '../../shared/money/money';
import type { InventoryService } from '../inventory/inventory.service';
import type { CreateCategoryInput, GenerateSeatsInput } from './seating.schemas';

export class SeatingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly inventoryService: InventoryService,
    private readonly authz: AuthorizationService,
  ) {}

  async getEventOptions(subject: AuthSubject, eventId: string) {
    this.authz.assertCan(subject, 'event:read');

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, archivedAt: null },
      select: { id: true },
    });
    if (!event) {
      throw new NotFoundError('Event not found');
    }

    const [categories, seats] = await Promise.all([
      this.prisma.ticketCategory.findMany({
        where: { eventId },
        orderBy: { priceMinor: 'asc' },
      }),
      this.prisma.eventSeat.findMany({
        where: { eventId },
        orderBy: [{ rowLabel: 'asc' }, { seatNumber: 'asc' }],
      }),
    ]);

    return { categories, seats };
  }

  async createCategory(
    subject: AuthSubject,
    eventId: string,
    input: CreateCategoryInput,
  ) {
    this.authz.assertCan(subject, 'event:manage');
    const money = Money.ofMinor(input.priceMinor, input.currencyCode);

    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.findFirst({
        where: { id: eventId, archivedAt: null },
        select: { id: true },
      });
      if (!event) {
        throw new NotFoundError('Event not found');
      }

      try {
        const category = await tx.ticketCategory.create({
          data: {
            eventId,
            name: input.name.trim(),
            description: input.description ? input.description.trim() : null,
            priceMinor: money.amountMinor,
            currencyCode: money.currencyCode,
            capacity: input.capacity,
            seatsAvailable: input.capacity,
          },
        });
        await this.inventoryService.increaseInventory(
          eventId,
          input.capacity,
          tx,
        );
        return category;
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new ConflictError(
            `Tier "${input.name}" already exists for this event`,
            'CATEGORY_ALREADY_EXISTS',
          );
        }
        throw err;
      }
    });
  }

  async generateSeats(
    subject: AuthSubject,
    eventId: string,
    input: GenerateSeatsInput,
  ) {
    this.authz.assertCan(subject, 'event:manage');

    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.findFirst({
        where: { id: eventId, archivedAt: null },
        select: { id: true },
      });
      if (!event) {
        throw new NotFoundError('Event not found');
      }

      if (input.categoryId) {
        const cat = await tx.ticketCategory.findFirst({
          where: { id: input.categoryId, eventId },
          select: { id: true },
        });
        if (!cat) {
          throw new NotFoundError('Ticket category not found for this event');
        }
      }

      const payload: Prisma.EventSeatCreateManyInput[] = [];
      for (const rawRow of input.rows) {
        const rowLabel = rawRow.trim().toUpperCase();
        for (let num = 1; num <= input.seatsPerRow; num += 1) {
          payload.push({
            eventId,
            categoryId: input.categoryId ?? null,
            section: input.section.trim(),
            rowLabel,
            seatNumber: num,
            seatCode: `${rowLabel}${num}`,
            status: 'AVAILABLE',
          });
        }
      }

      const created = await tx.eventSeat.createMany({
        data: payload,
        skipDuplicates: true,
      });

      // Keep aggregate event inventory aligned when adding standalone assigned seats.
      if (!input.categoryId && created.count > 0) {
        await this.inventoryService.increaseInventory(eventId, created.count, tx);
      }

      return tx.eventSeat.findMany({
        where: { eventId },
        orderBy: [{ rowLabel: 'asc' }, { seatNumber: 'asc' }],
      });
    });
  }
}
