import { randomUUID } from 'node:crypto';
import type { BookingStatus } from '@prisma/client';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import {
  ConflictError,
  NotFoundError,
  UnprocessableEntityError,
} from '../../shared/errors/app-error';
import type { DomainEventPublisher } from '../../shared/events/domain-event';
import type { BookingLifecycle } from '../bookings/booking-lifecycle';
import type { TransactionRunner } from '../bookings/bookings.service';
import type { PrismaTx } from '../inventory/inventory.service';
import type { PaymentProviderAdapter } from './payment-provider';
import type {
  PaymentRecord,
  PaymentsRepository,
} from './payments.repository';

export interface PayableBookingSnapshot {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPriceMinor: number;
  currencyCode: string;
  status: BookingStatus;
  expiresAt: Date | null;
}

export interface BookingPaymentCoordinator {
  getBookingSnapshot(
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<PayableBookingSnapshot | null>;
  markPendingPaymentIfReserved(
    bookingId: string,
    now: Date,
    tx?: PrismaTx,
  ): Promise<void>;
  confirmIfPayable(
    bookingId: string,
    now: Date,
    tx?: PrismaTx,
  ): Promise<boolean>;
}

export interface InitiatePaymentResult {
  payment: PaymentRecord;
  checkoutUrl?: string;
  replayed: boolean;
}

export class PaymentsService {
  constructor(
    private readonly paymentsRepository: PaymentsRepository,
    private readonly providerAdapter: PaymentProviderAdapter,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
    private readonly eventBus: DomainEventPublisher,
    private readonly runInTransaction: TransactionRunner,
    private readonly bookingCoordinator?: BookingPaymentCoordinator,
    private readonly lifecycle?: BookingLifecycle,
  ) {}

  async initiatePayment(
    subject: AuthSubject,
    bookingId: string,
    idempotencyKey: string,
  ): Promise<InitiatePaymentResult> {
    if (!this.bookingCoordinator || !this.lifecycle) {
      throw new Error('BookingPaymentCoordinator and BookingLifecycle are required');
    }

    const now = this.clock.now();
    const booking = await this.bookingCoordinator.getBookingSnapshot(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    this.authz.assertCan(subject, 'booking:pay', {
      ownerUserId: booking.userId,
    });

    const existing = await this.paymentsRepository.findByBookingAndIdempotencyKey(
      bookingId,
      idempotencyKey,
    );
    if (existing) {
      return { payment: existing, replayed: true };
    }

    this.lifecycle.assertPayable({
      status: booking.status,
      expiresAt: booking.expiresAt,
      now,
    });

    const providerInit = await this.providerAdapter.initiatePayment({
      bookingId: booking.id,
      amountMinor: booking.totalPriceMinor,
      currencyCode: booking.currencyCode,
      idempotencyKey,
    });

    const payment = await this.runInTransaction(async (tx) => {
      const fresh = await this.bookingCoordinator!.getBookingSnapshot(
        bookingId,
        tx,
      );
      if (!fresh) {
        throw new NotFoundError('Booking not found');
      }
      this.lifecycle!.assertPayable({
        status: fresh.status,
        expiresAt: fresh.expiresAt,
        now,
      });

      await this.bookingCoordinator!.markPendingPaymentIfReserved(
        bookingId,
        now,
        tx,
      );

      return this.paymentsRepository.create(
        {
          bookingId: fresh.id,
          provider: this.providerAdapter.providerName,
          providerReference: providerInit.providerReference,
          amountMinor: fresh.totalPriceMinor,
          currencyCode: fresh.currencyCode,
          paymentStatus: 'PENDING',
          idempotencyKey,
        },
        tx,
      );
    });

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'payment.initiated',
      occurredAt: this.clock.now(),
      payload: {
        paymentId: payment.id,
        bookingId: payment.bookingId,
        provider: payment.provider,
        amountMinor: payment.amountMinor,
        currencyCode: payment.currencyCode,
      },
    });

    return {
      payment,
      checkoutUrl: providerInit.checkoutUrl,
      replayed: false,
    };
  }

  async processPaymentOutcome(params: {
    provider: string;
    providerReference: string;
    outcome: 'SUCCEEDED' | 'FAILED';
    failureReason?: string;
  }): Promise<{ payment: PaymentRecord; bookingStatus: BookingStatus }> {
    const now = this.clock.now();

    const result = await this.runInTransaction(async (tx) => {
      const payment = await this.paymentsRepository.findByProviderReference(
        params.provider,
        params.providerReference,
        tx,
      );
      if (!payment) {
        throw new NotFoundError('Payment record not found');
      }

      if (payment.paymentStatus === 'SUCCEEDED') {
        throw new ConflictError(
          'Payment has already succeeded',
          'DUPLICATE_PAYMENT_CONFIRMATION',
        );
      }

      const booking = this.bookingCoordinator
        ? await this.bookingCoordinator.getBookingSnapshot(payment.bookingId, tx)
        : null;

      if (params.outcome === 'FAILED') {
        const updatedPayment = await this.paymentsRepository.markFailedIfPending(
          payment.id,
          params.failureReason ?? 'Payment failed',
          tx,
        );
        if (!updatedPayment) {
          throw new ConflictError('Payment is no longer pending');
        }
        return {
          payment: updatedPayment,
          bookingStatus: booking?.status ?? 'PENDING_PAYMENT',
          bookingSnapshot: booking,
        };
      }

      if (!booking || !this.bookingCoordinator) {
        throw new NotFoundError('Booking not found for payment');
      }

      const confirmed = await this.bookingCoordinator.confirmIfPayable(
        booking.id,
        now,
        tx,
      );
      if (!confirmed) {
        throw new UnprocessableEntityError(
          'Late payment received for inactive or expired booking; reconciliation required',
          'LATE_PAYMENT_FOR_INACTIVE_BOOKING',
        );
      }

      const updatedPayment = await this.paymentsRepository.markSucceededIfPending(
        payment.id,
        tx,
      );
      if (!updatedPayment) {
        throw new ConflictError(
          'Payment has already been finalized',
          'DUPLICATE_PAYMENT_CONFIRMATION',
        );
      }

      return {
        payment: updatedPayment,
        bookingStatus: 'CONFIRMED' as BookingStatus,
        bookingSnapshot: booking,
      };
    });

    if (params.outcome === 'SUCCEEDED') {
      await this.eventBus.publish({
        eventId: randomUUID(),
        type: 'payment.succeeded',
        occurredAt: this.clock.now(),
        payload: {
          paymentId: result.payment.id,
          bookingId: result.payment.bookingId,
          provider: result.payment.provider,
          providerReference: result.payment.providerReference,
          amountMinor: result.payment.amountMinor,
          currencyCode: result.payment.currencyCode,
        },
      });
      if (result.bookingSnapshot) {
        await this.eventBus.publish({
          eventId: randomUUID(),
          type: 'booking.confirmed',
          occurredAt: this.clock.now(),
          payload: {
            bookingId: result.bookingSnapshot.id,
            eventId: result.bookingSnapshot.eventId,
            userId: result.bookingSnapshot.userId,
            tickets: result.bookingSnapshot.tickets,
            totalPriceMinor: result.bookingSnapshot.totalPriceMinor,
            currencyCode: result.bookingSnapshot.currencyCode,
          },
        });
      }
    } else {
      await this.eventBus.publish({
        eventId: randomUUID(),
        type: 'payment.failed',
        occurredAt: this.clock.now(),
        payload: {
          paymentId: result.payment.id,
          bookingId: result.payment.bookingId,
          provider: result.payment.provider,
          ...(result.payment.failureReason !== null
            ? { reason: result.payment.failureReason }
            : {}),
        },
      });
    }

    return {
      payment: result.payment,
      bookingStatus: result.bookingStatus,
    };
  }

  async listBookingPayments(
    subject: AuthSubject,
    bookingId: string,
  ): Promise<PaymentRecord[]> {
    if (!this.bookingCoordinator) {
      throw new Error('BookingPaymentCoordinator is required');
    }
    const booking = await this.bookingCoordinator.getBookingSnapshot(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    this.authz.assertCan(subject, 'payment:read', {
      ownerUserId: booking.userId,
    });
    return this.paymentsRepository.findByBookingId(bookingId);
  }
}
