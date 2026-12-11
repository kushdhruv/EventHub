import { randomUUID } from 'node:crypto';
import type { RefundStatus } from '@prisma/client';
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
import { Money } from '../../shared/money/money';
import { isUniqueConstraintError } from '../bookings/bookings.repository';
import type { TransactionRunner } from '../bookings/bookings.service';
import type { PrismaTx } from '../inventory/inventory.service';
import type { PaymentProviderAdapter } from '../payments/payment-provider';
import type { PaymentRecord } from '../payments/payments.repository';
import type {
  BookingPaymentCoordinator,
  RefundOutcomeHandler,
} from '../payments/payments.service';
import type { RefundRecord, RefundsRepository } from './refunds.repository';
import type { CreateRefundInput } from './refunds.schemas';

export interface RefundPaymentLookup {
  findLatestSucceededPaymentForBooking(
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null>;
}

export interface RequestRefundResult {
  refund: RefundRecord;
  replayed: boolean;
}

export interface RefundReconciliationSummary {
  checkedCount: number;
  succeededCount: number;
  failedCount: number;
}

export class RefundsService implements RefundOutcomeHandler {
  constructor(
    private readonly refundsRepository: RefundsRepository,
    private readonly paymentLookup: RefundPaymentLookup,
    private readonly bookingCoordinator: BookingPaymentCoordinator,
    private readonly providerAdapter: PaymentProviderAdapter,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
    private readonly eventBus: DomainEventPublisher,
    private readonly runInTransaction: TransactionRunner,
  ) {}

  async requestRefund(
    subject: AuthSubject,
    bookingId: string,
    input: CreateRefundInput,
    idempotencyKey: string,
  ): Promise<RequestRefundResult> {
    const booking = await this.bookingCoordinator.getBookingSnapshot(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    this.authz.assertCan(subject, 'booking:refund', {
      ownerUserId: booking.userId,
    });

    const succeededPayment =
      await this.paymentLookup.findLatestSucceededPaymentForBooking(bookingId);
    if (!succeededPayment || !succeededPayment.providerReference) {
      throw new UnprocessableEntityError(
        'No succeeded payment found for this booking',
        'NO_REFUNDABLE_PAYMENT',
      );
    }

    const existing =
      await this.refundsRepository.findByPaymentAndIdempotencyKey(
        succeededPayment.id,
        idempotencyKey,
      );
    if (existing) {
      return { refund: existing, replayed: true };
    }

    let txResult: RequestRefundResult;
    try {
      txResult = await this.runInTransaction(async (tx) => {
        // Serialize concurrent refund calculations & idempotency checks against the payment row.
        await this.refundsRepository.lockPaymentRow(succeededPayment.id, tx);

        const existingInTx =
          await this.refundsRepository.findByPaymentAndIdempotencyKey(
            succeededPayment.id,
            idempotencyKey,
            tx,
          );
        if (existingInTx) {
          return { refund: existingInTx, replayed: true };
        }

        const alreadyCommitted =
          await this.refundsRepository.sumCommittedRefundsForPayment(
            succeededPayment.id,
            tx,
          );
        const remainingMinor = succeededPayment.amountMinor - alreadyCommitted;
        const requestedMinor = input.amountMinor ?? remainingMinor;

        if (requestedMinor <= 0 || requestedMinor > remainingMinor) {
          throw new UnprocessableEntityError(
            `Refund amount (${requestedMinor}) exceeds remaining refundable balance (${remainingMinor})`,
            'REFUND_EXCEEDS_PAYMENT',
          );
        }

        const money = Money.ofMinor(requestedMinor, succeededPayment.currencyCode);
        const providerResp = await this.providerAdapter.initiateRefund({
          paymentReference: succeededPayment.providerReference!,
          amountMinor: money.amountMinor,
          currencyCode: money.currencyCode,
          idempotencyKey,
          reason: input.reason,
        });

        const status: RefundStatus =
          providerResp.immediateOutcome === 'SUCCEEDED'
            ? 'SUCCEEDED'
            : providerResp.immediateOutcome === 'FAILED'
              ? 'FAILED'
              : 'PENDING';

        const created = await this.refundsRepository.create(
          {
            paymentId: succeededPayment.id,
            bookingId: booking.id,
            amountMinor: money.amountMinor,
            currencyCode: money.currencyCode,
            provider: succeededPayment.provider,
            providerRefundReference: providerResp.providerRefundReference,
            refundStatus: status,
            idempotencyKey,
            reason: input.reason,
            ...(providerResp.failureReason !== undefined
              ? { failureReason: providerResp.failureReason }
              : {}),
          },
          tx,
        );

        return { refund: created, replayed: false };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const winner =
          await this.refundsRepository.findByPaymentAndIdempotencyKey(
            succeededPayment.id,
            idempotencyKey,
          );
        if (winner) {
          return { refund: winner, replayed: true };
        }
      }
      throw error;
    }

    if (txResult.replayed) {
      return txResult;
    }

    await this.eventBus.publish({
      eventId: randomUUID(),
      type: 'refund.initiated',
      occurredAt: this.clock.now(),
      payload: {
        refundId: txResult.refund.id,
        paymentId: txResult.refund.paymentId,
        bookingId: txResult.refund.bookingId,
        amountMinor: txResult.refund.amountMinor,
        currencyCode: txResult.refund.currencyCode,
      },
    });

    return txResult;
  }

  async processRefundOutcome(
    params: {
      provider: string;
      providerRefundReference: string;
      outcome: 'SUCCEEDED' | 'FAILED';
      failureReason?: string;
    },
    existingTx?: PrismaTx,
  ): Promise<RefundRecord> {
    const execute = async (tx: PrismaTx): Promise<RefundRecord> => {
      const refund = await this.refundsRepository.findByProviderReference(
        params.provider,
        params.providerRefundReference,
        tx,
      );
      if (!refund) {
        throw new NotFoundError('Refund record not found');
      }

      if (refund.refundStatus !== 'PENDING') {
        throw new ConflictError(
          'Refund has already been finalized',
          'DUPLICATE_REFUND_OUTCOME',
        );
      }

      const updated =
        params.outcome === 'SUCCEEDED'
          ? await this.refundsRepository.markSucceededIfPending(refund.id, tx)
          : await this.refundsRepository.markFailedIfPending(
              refund.id,
              params.failureReason ?? 'Refund failed',
              tx,
            );

      if (!updated) {
        throw new ConflictError('Refund is no longer pending');
      }
      return updated;
    };

    const updated = existingTx
      ? await execute(existingTx)
      : await this.runInTransaction(execute);

    if (updated.refundStatus === 'SUCCEEDED') {
      await this.eventBus.publish({
        eventId: randomUUID(),
        type: 'refund.succeeded',
        occurredAt: this.clock.now(),
        payload: {
          refundId: updated.id,
          paymentId: updated.paymentId,
          bookingId: updated.bookingId,
          amountMinor: updated.amountMinor,
          currencyCode: updated.currencyCode,
        },
      });
    } else if (updated.refundStatus === 'FAILED') {
      await this.eventBus.publish({
        eventId: randomUUID(),
        type: 'refund.failed',
        occurredAt: this.clock.now(),
        payload: {
          refundId: updated.id,
          paymentId: updated.paymentId,
          bookingId: updated.bookingId,
          ...(updated.failureReason !== null
            ? { reason: updated.failureReason }
            : {}),
        },
      });
    }

    return updated;
  }

  async reconcilePendingRefunds(): Promise<RefundReconciliationSummary> {
    const pending = await this.refundsRepository.findPendingByProvider(
      this.providerAdapter.providerName,
    );

    let succeededCount = 0;
    let failedCount = 0;

    for (const refund of pending) {
      if (!refund.providerRefundReference) continue;
      const status = await this.providerAdapter.getRefundStatus(
        refund.providerRefundReference,
      );
      if (status.outcome === 'PENDING') continue;

      await this.processRefundOutcome({
        provider: refund.provider,
        providerRefundReference: refund.providerRefundReference,
        outcome: status.outcome,
        ...(status.failureReason !== undefined
          ? { failureReason: status.failureReason }
          : {}),
      });

      if (status.outcome === 'SUCCEEDED') {
        succeededCount += 1;
      } else {
        failedCount += 1;
      }
    }

    return {
      checkedCount: pending.length,
      succeededCount,
      failedCount,
    };
  }

  async listBookingRefunds(
    subject: AuthSubject,
    bookingId: string,
  ): Promise<RefundRecord[]> {
    const booking = await this.bookingCoordinator.getBookingSnapshot(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    this.authz.assertCan(subject, 'refund:read', {
      ownerUserId: booking.userId,
    });
    return this.refundsRepository.findByBookingId(bookingId);
  }
}
