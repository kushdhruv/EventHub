import { createHash, randomUUID } from 'node:crypto';
import type { BookingStatus } from '@prisma/client';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableEntityError,
} from '../../shared/errors/app-error';
import type { DomainEventPublisher } from '../../shared/events/domain-event';
import { isUniqueConstraintError } from '../bookings/bookings.repository';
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
  lockBookingRow?(bookingId: string, tx: PrismaTx): Promise<void>;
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

export interface RefundOutcomeHandler {
  processRefundOutcome(
    params: {
      provider: string;
      providerRefundReference: string;
      outcome: 'SUCCEEDED' | 'FAILED';
      failureReason?: string;
    },
    tx?: PrismaTx,
  ): Promise<unknown>;
}

export interface InitiatePaymentResult {
  payment: PaymentRecord;
  checkoutUrl?: string;
  replayed: boolean;
}

export interface PaymentReconciliationSummary {
  checkedCount: number;
  confirmedCount: number;
  failedCount: number;
  latePaymentCount: number;
}

export interface WebhookInput {
  provider: string;
  rawBody: string;
  signature: string;
  payload: {
    eventId: string;
    eventType:
      | 'payment.succeeded'
      | 'payment.failed'
      | 'refund.succeeded'
      | 'refund.failed';
    providerReference: string;
    failureReason?: string;
  };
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
    private refundOutcomeHandler?: RefundOutcomeHandler,
  ) {}

  setRefundOutcomeHandler(handler: RefundOutcomeHandler): void {
    this.refundOutcomeHandler = handler;
  }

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

    let txResult: {
      payment: PaymentRecord;
      checkoutUrl?: string;
      replayed: boolean;
    };

    try {
      txResult = await this.runInTransaction(async (tx) => {
        if (this.bookingCoordinator!.lockBookingRow) {
          await this.bookingCoordinator!.lockBookingRow(bookingId, tx);
        }

        const existingInTx =
          await this.paymentsRepository.findByBookingAndIdempotencyKey(
            bookingId,
            idempotencyKey,
            tx,
          );
        if (existingInTx) {
          return { payment: existingInTx, replayed: true };
        }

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

        const providerInit = await this.providerAdapter.initiatePayment({
          bookingId: fresh.id,
          amountMinor: fresh.totalPriceMinor,
          currencyCode: fresh.currencyCode,
          idempotencyKey,
        });

        await this.bookingCoordinator!.markPendingPaymentIfReserved(
          bookingId,
          now,
          tx,
        );

        const created = await this.paymentsRepository.create(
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

        return {
          payment: created,
          checkoutUrl: providerInit.checkoutUrl,
          replayed: false,
        };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const winner =
          await this.paymentsRepository.findByBookingAndIdempotencyKey(
            bookingId,
            idempotencyKey,
          );
        if (winner) {
          return { payment: winner, replayed: true };
        }
      }
      throw error;
    }

    if (txResult.replayed) {
      return { payment: txResult.payment, replayed: true };
    }

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'payment.initiated',
      occurredAt: this.clock.now(),
      payload: {
        paymentId: txResult.payment.id,
        bookingId: txResult.payment.bookingId,
        provider: txResult.payment.provider,
        amountMinor: txResult.payment.amountMinor,
        currencyCode: txResult.payment.currencyCode,
      },
    });

    return {
      payment: txResult.payment,
      ...(txResult.checkoutUrl !== undefined
        ? { checkoutUrl: txResult.checkoutUrl }
        : {}),
      replayed: false,
    };
  }

  async processPaymentOutcome(
    params: {
      provider: string;
      providerReference: string;
      outcome: 'SUCCEEDED' | 'FAILED';
      failureReason?: string;
    },
    existingTx?: PrismaTx,
  ): Promise<{ payment: PaymentRecord; bookingStatus: BookingStatus }> {
    const now = this.clock.now();

    const execute = async (tx: PrismaTx) => {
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
    };

    const result = existingTx
      ? await execute(existingTx)
      : await this.runInTransaction(execute);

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

  async handleWebhook(
    input: WebhookInput,
  ): Promise<{ received: true; duplicate: boolean }> {
    if (input.provider !== this.providerAdapter.providerName) {
      throw new NotFoundError(`Unsupported payment provider: ${input.provider}`);
    }

    if (
      !input.signature ||
      !this.providerAdapter.verifyWebhookSignature(input.rawBody, input.signature)
    ) {
      throw new UnauthorizedError('Invalid webhook signature');
    }

    const payloadHash = createHash('sha256')
      .update(input.rawBody)
      .digest('hex');

    const duplicate = await this.runInTransaction(async (tx) => {
      const recorded = await this.paymentsRepository.tryRecordWebhookEvent(
        {
          provider: input.provider,
          providerEventId: input.payload.eventId,
          eventType: input.payload.eventType,
          providerReference: input.payload.providerReference,
          payloadHash,
          processedAt: this.clock.now(),
        },
        tx,
      );

      if (!recorded) {
        return true;
      }

      if (
        input.payload.eventType === 'payment.succeeded' ||
        input.payload.eventType === 'payment.failed'
      ) {
        await this.processPaymentOutcome(
          {
            provider: input.provider,
            providerReference: input.payload.providerReference,
            outcome:
              input.payload.eventType === 'payment.succeeded'
                ? 'SUCCEEDED'
                : 'FAILED',
            ...(input.payload.failureReason !== undefined
              ? { failureReason: input.payload.failureReason }
              : {}),
          },
          tx,
        );
      } else if (
        this.refundOutcomeHandler &&
        (input.payload.eventType === 'refund.succeeded' ||
          input.payload.eventType === 'refund.failed')
      ) {
        await this.refundOutcomeHandler.processRefundOutcome(
          {
            provider: input.provider,
            providerRefundReference: input.payload.providerReference,
            outcome:
              input.payload.eventType === 'refund.succeeded'
                ? 'SUCCEEDED'
                : 'FAILED',
            ...(input.payload.failureReason !== undefined
              ? { failureReason: input.payload.failureReason }
              : {}),
          },
          tx,
        );
      }

      return false;
    });

    return { received: true, duplicate };
  }

  async reconcilePendingPayments(
    subject?: AuthSubject,
  ): Promise<PaymentReconciliationSummary> {
    if (subject) {
      this.authz.assertCan(subject, 'payment:reconcile');
    }

    const pending = await this.paymentsRepository.findPendingByProvider(
      this.providerAdapter.providerName,
    );

    let confirmedCount = 0;
    let failedCount = 0;
    let latePaymentCount = 0;

    for (const payment of pending) {
      if (!payment.providerReference) continue;
      const status = await this.providerAdapter.getPaymentStatus(
        payment.providerReference,
      );
      if (status.outcome === 'PENDING') continue;

      try {
        await this.processPaymentOutcome({
          provider: payment.provider,
          providerReference: payment.providerReference,
          outcome: status.outcome,
          ...(status.failureReason !== undefined
            ? { failureReason: status.failureReason }
            : {}),
        });
        if (status.outcome === 'SUCCEEDED') {
          confirmedCount += 1;
        } else {
          failedCount += 1;
        }
      } catch (error) {
        if (
          error instanceof UnprocessableEntityError &&
          error.code === 'LATE_PAYMENT_FOR_INACTIVE_BOOKING'
        ) {
          latePaymentCount += 1;
        } else if (
          error instanceof ConflictError &&
          error.code === 'DUPLICATE_PAYMENT_CONFIRMATION'
        ) {
          // Already confirmed concurrently
        } else {
          throw error;
        }
      }
    }

    return {
      checkedCount: pending.length,
      confirmedCount,
      failedCount,
      latePaymentCount,
    };
  }

  async findLatestSucceededPaymentForBooking(
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null> {
    return this.paymentsRepository.findLatestSucceededByBookingId(bookingId, tx);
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
