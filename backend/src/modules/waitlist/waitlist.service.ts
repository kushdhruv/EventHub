import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import {
  ConflictError,
  NotFoundError,
} from '../../shared/errors/app-error';
import type { DomainEventPublisher } from '../../shared/events/domain-event';
import type { OutboxRepository } from '../../shared/events/outbox.repository';
import { Money } from '../../shared/money/money';
import { generateBookingReference } from '../../shared/references/booking-reference';
import type { InventoryService, PrismaTx } from '../inventory/inventory.service';
import type { JoinWaitlistInput } from './waitlist.schemas';

export interface WaitlistPromoterPort {
  promoteAfterRelease(eventId: string, tx?: PrismaTx): Promise<number>;
}

export class WaitlistService implements WaitlistPromoterPort {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly inventoryService: InventoryService,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
    private readonly eventBus: DomainEventPublisher,
    private readonly outboxRepository: OutboxRepository,
    private readonly reservationTtlSeconds = 900,
  ) {}

  async joinWaitlist(
    subject: AuthSubject,
    eventId: string,
    input: JoinWaitlistInput,
  ) {
    this.authz.assertCan(subject, 'waitlist:join');
    const now = this.clock.now();

    const event = await this.prisma.event.findFirst({
      where: { id: eventId, archivedAt: null },
      select: { id: true, startsAt: true, seatsAvailable: true },
    });
    if (!event) {
      throw new NotFoundError('Event not found');
    }
    if (event.startsAt <= now) {
      throw new ConflictError('Event has already started', 'EVENT_ALREADY_STARTED');
    }

    if (input.categoryId) {
      const cat = await this.prisma.ticketCategory.findFirst({
        where: { id: input.categoryId, eventId },
        select: { id: true, seatsAvailable: true },
      });
      if (!cat) {
        throw new NotFoundError('Ticket category not found');
      }
      if (cat.seatsAvailable >= input.tickets) {
        throw new ConflictError(
          'Tickets are still available for booking in this tier',
          'SEATS_AVAILABLE',
        );
      }
    } else if (event.seatsAvailable >= input.tickets) {
      throw new ConflictError(
        'Seats are still available for immediate booking',
        'SEATS_AVAILABLE',
      );
    }

    try {
      const entry = await this.prisma.waitlistEntry.create({
        data: {
          eventId,
          userId: subject.userId,
          categoryId: input.categoryId ?? null,
          requestedTickets: input.tickets,
          status: 'WAITING',
        },
        include: {
          event: { select: { id: true, code: true, name: true, venue: true, startsAt: true } },
          ticketCategory: { select: { id: true, name: true } },
        },
      });

      const ahead = await this.prisma.waitlistEntry.count({
        where: {
          eventId,
          status: 'WAITING',
          createdAt: { lte: entry.createdAt },
        },
      });

      return { entry, position: Math.max(1, ahead) };
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictError(
          'You are already on the waitlist for this event',
          'ALREADY_WAITLISTED',
        );
      }
      throw err;
    }
  }

  async listMyWaitlist(subject: AuthSubject) {
    this.authz.assertCan(subject, 'waitlist:read');

    const entries = await this.prisma.waitlistEntry.findMany({
      where: { userId: subject.userId },
      include: {
        event: { select: { id: true, code: true, name: true, venue: true, startsAt: true } },
        ticketCategory: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    const enriched = await Promise.all(
      entries.map(async (entry) => {
        const position =
          entry.status === 'WAITING'
            ? await this.prisma.waitlistEntry.count({
                where: {
                  eventId: entry.eventId,
                  status: 'WAITING',
                  createdAt: { lte: entry.createdAt },
                },
              })
            : null;
        return { ...entry, position };
      }),
    );

    return enriched;
  }

  async leaveWaitlist(subject: AuthSubject, entryId: string): Promise<void> {
    const entry = await this.prisma.waitlistEntry.findUnique({
      where: { id: entryId },
    });
    if (!entry) {
      throw new NotFoundError('Waitlist entry not found');
    }
    this.authz.assertCan(subject, 'waitlist:cancel', { ownerUserId: entry.userId });

    await this.prisma.waitlistEntry.update({
      where: { id: entryId },
      data: { status: 'CANCELLED' },
    });
  }

  async promoteAfterRelease(eventId: string): Promise<number> {
    const now = this.clock.now();
    const candidates = await this.prisma.waitlistEntry.findMany({
      where: { eventId, status: 'WAITING' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 10,
    });

    let promotedCount = 0;
    for (const candidate of candidates) {
      const promoted = await this.prisma
        .$transaction(async (db) => {
          const claimed = await db.waitlistEntry.updateMany({
            where: { id: candidate.id, status: 'WAITING' },
            data: { status: 'PROMOTED' },
          });
          if (claimed.count !== 1) {
            return null;
          }

          let unitPriceMinor: number;
          let currencyCode: string;
          let categoryName: string | null = null;

          if (
            candidate.categoryId &&
            this.inventoryService.reserveCategoryInventory
          ) {
            const catRes = await this.inventoryService.reserveCategoryInventory(
              eventId,
              candidate.categoryId,
              candidate.requestedTickets,
              now,
              db,
            );
            unitPriceMinor = catRes.priceMinor;
            currencyCode = catRes.currencyCode;
            categoryName = catRes.categoryName;
          } else {
            const invRes = await this.inventoryService.reserveInventory(
              eventId,
              candidate.requestedTickets,
              now,
              db,
            );
            unitPriceMinor = invRes.priceMinor;
            currencyCode = invRes.currencyCode;
          }

          const unitMoney = Money.ofMinor(unitPriceMinor, currencyCode);
          const totalMoney = unitMoney.multiply(candidate.requestedTickets);
          const expiresAt = new Date(
            now.getTime() + this.reservationTtlSeconds * 1000,
          );
          const referenceCode = generateBookingReference();

          const booking = await db.booking.create({
            data: {
              referenceCode,
              userId: candidate.userId,
              eventId,
              categoryId: candidate.categoryId,
              categoryName,
              tickets: candidate.requestedTickets,
              unitPriceMinor: unitMoney.amountMinor,
              totalPriceMinor: totalMoney.amountMinor,
              currencyCode: unitMoney.currencyCode,
              bookedAt: now,
              status: 'RESERVED',
              expiresAt,
            },
          });

          await db.waitlistEntry.update({
            where: { id: candidate.id },
            data: {
              promotedBookingId: booking.id,
              expiresAt,
            },
          });

          await this.outboxRepository.enqueue(
            {
              eventType: 'waitlist.promoted',
              aggregateType: 'WaitlistEntry',
              aggregateId: candidate.id,
              payload: {
                entryId: candidate.id,
                bookingId: booking.id,
                bookingRef: referenceCode,
                eventId,
                userId: candidate.userId,
                tickets: candidate.requestedTickets,
              },
            },
            db,
          );

          return {
            bookingId: booking.id,
            bookingRef: referenceCode,
          };
        })
        .catch(() => null);

      if (promoted) {
        promotedCount += 1;
        await this.eventBus.publish({
          eventId: randomUUID(),
          type: 'waitlist.promoted',
          occurredAt: now,
          payload: {
            entryId: candidate.id,
            bookingId: promoted.bookingId,
            bookingRef: promoted.bookingRef,
            eventId,
            userId: candidate.userId,
            tickets: candidate.requestedTickets,
          },
        });
      }
    }

    return promotedCount;
  }
}
