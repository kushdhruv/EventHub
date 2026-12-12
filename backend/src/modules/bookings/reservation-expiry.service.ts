import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Clock } from '../../shared/clock/clock';
import type { DomainEventPublisher } from '../../shared/events/domain-event';
import type { InventoryService } from '../inventory/inventory.service';
import type { WaitlistPromoterPort } from '../waitlist/waitlist.service';

export interface ExpirySweepResult {
  expiredCount: number;
  expiredBookingIds: string[];
}

/**
 * Persistent PostgreSQL-backed reservation expiry processor.
 * Releases seats, categories, and assigned seats atomically, then triggers FIFO waitlist promotion.
 */
export class ReservationExpiryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly inventoryService: InventoryService,
    private readonly clock: Clock,
    private readonly eventBus: DomainEventPublisher,
    private readonly waitlistPromoter?: WaitlistPromoterPort,
  ) {}

  async expireExpiredReservations(batchSize = 100): Promise<ExpirySweepResult> {
    const now = this.clock.now();
    const candidates = await this.prisma.booking.findMany({
      where: {
        status: { in: ['RESERVED', 'PENDING_PAYMENT'] },
        expiresAt: { lte: now },
      },
      select: { id: true },
      orderBy: { expiresAt: 'asc' },
      take: batchSize,
    });

    const expiredBookingIds: string[] = [];

    for (const candidate of candidates) {
      const expired = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<
          Array<{
            id: string;
            event_id: string;
            category_id: string | null;
            user_id: string;
            tickets: number;
          }>
        >`
          UPDATE bookings
          SET status = 'EXPIRED'::"BookingStatus"
          WHERE id = ${candidate.id}::uuid
            AND status IN ('RESERVED'::"BookingStatus", 'PENDING_PAYMENT'::"BookingStatus")
            AND expires_at IS NOT NULL
            AND expires_at <= ${now}
          RETURNING id, event_id, category_id, user_id, tickets
        `;

        const row = rows[0];
        if (!row) {
          return null;
        }

        await this.inventoryService.releaseInventory(row.event_id, row.tickets, tx);
        if (row.category_id && this.inventoryService.releaseCategoryInventory) {
          await this.inventoryService.releaseCategoryInventory(
            row.event_id,
            row.category_id,
            row.tickets,
            tx,
          );
        }
        if (this.inventoryService.releaseAssignedSeats) {
          await this.inventoryService.releaseAssignedSeats(row.id, tx);
        }
        await tx.waitlistEntry.updateMany({
          where: { promotedBookingId: row.id, status: 'PROMOTED' },
          data: { status: 'EXPIRED' },
        });
        return row;
      });

      if (expired) {
        expiredBookingIds.push(expired.id);
        await this.eventBus.publish({
          eventId: randomUUID(),
          type: 'booking.expired',
          occurredAt: this.clock.now(),
          payload: {
            bookingId: expired.id,
            eventId: expired.event_id,
            userId: expired.user_id,
            restoredTickets: expired.tickets,
          },
        });
        if (this.waitlistPromoter) {
          await this.waitlistPromoter.promoteAfterRelease(expired.event_id);
        }
      }
    }

    return {
      expiredCount: expiredBookingIds.length,
      expiredBookingIds,
    };
  }
}
