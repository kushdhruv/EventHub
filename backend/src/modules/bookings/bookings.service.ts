import { randomUUID } from 'node:crypto';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import type { DomainEventPublisher } from '../../shared/events/domain-event';
import { Money } from '../../shared/money/money';
import type {
  InventoryService,
  PrismaTx,
} from '../inventory/inventory.service';
import type { BookingLifecycle } from './booking-lifecycle';
import type {
  BookingRecord,
  BookingsRepository,
} from './bookings.repository';
import type { CreateBookingInput } from './bookings.schemas';

export type TransactionRunner = <T>(
  fn: (tx: PrismaTx) => Promise<T>,
) => Promise<T>;

export class BookingsService {
  constructor(
    private readonly bookingsRepository: BookingsRepository,
    private readonly inventoryService: InventoryService,
    private readonly lifecycle: BookingLifecycle,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
    private readonly eventBus: DomainEventPublisher,
    private readonly runInTransaction: TransactionRunner,
  ) {}

  async createBooking(
    subject: AuthSubject,
    input: CreateBookingInput,
  ): Promise<BookingRecord> {
    this.authz.assertCan(subject, 'event:book');

    const now = this.clock.now();

    const booking = await this.runInTransaction(async (tx) => {
      const reserved = await this.inventoryService.reserveInventory(
        input.eventId,
        input.tickets,
        now,
        tx,
      );

      const unitMoney = Money.ofMinor(reserved.priceMinor, reserved.currencyCode);
      const totalMoney = unitMoney.multiply(input.tickets);

      return this.bookingsRepository.create(
        {
          userId: subject.userId,
          eventId: input.eventId,
          tickets: input.tickets,
          unitPriceMinor: unitMoney.amountMinor,
          totalPriceMinor: totalMoney.amountMinor,
          currencyCode: unitMoney.currencyCode,
          bookedAt: now,
          status: this.lifecycle.initialStatus(),
        },
        tx,
      );
    });

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'booking.confirmed',
      occurredAt: this.clock.now(),
      payload: {
        bookingId: booking.id,
        eventId: booking.eventId,
        userId: booking.userId,
        tickets: booking.tickets,
        totalPriceMinor: booking.totalPriceMinor,
        currencyCode: booking.currencyCode,
      },
    });

    return booking;
  }
}
