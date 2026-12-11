import type { PrismaClient, RefundStatus } from '@prisma/client';
import type { PrismaTx } from '../inventory/inventory.service';

export interface RefundRecord {
  id: string;
  paymentId: string;
  bookingId: string;
  amountMinor: number;
  currencyCode: string;
  provider: string;
  providerRefundReference: string | null;
  refundStatus: RefundStatus;
  idempotencyKey: string;
  reason: string;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateRefundData {
  paymentId: string;
  bookingId: string;
  amountMinor: number;
  currencyCode: string;
  provider: string;
  providerRefundReference: string | null;
  refundStatus: RefundStatus;
  idempotencyKey: string;
  reason: string;
  failureReason?: string | null;
}

export interface RefundsRepository {
  findByPaymentAndIdempotencyKey(
    paymentId: string,
    idempotencyKey: string,
    tx?: PrismaTx,
  ): Promise<RefundRecord | null>;
  findByProviderReference(
    provider: string,
    providerRefundReference: string,
    tx?: PrismaTx,
  ): Promise<RefundRecord | null>;
  findByBookingId(bookingId: string): Promise<RefundRecord[]>;
  findPendingByProvider(provider: string): Promise<RefundRecord[]>;
  sumCommittedRefundsForPayment(
    paymentId: string,
    tx?: PrismaTx,
  ): Promise<number>;
  lockPaymentRow(paymentId: string, tx: PrismaTx): Promise<void>;
  create(data: CreateRefundData, tx?: PrismaTx): Promise<RefundRecord>;
  markSucceededIfPending(
    id: string,
    tx?: PrismaTx,
  ): Promise<RefundRecord | null>;
  markFailedIfPending(
    id: string,
    failureReason: string | null,
    tx?: PrismaTx,
  ): Promise<RefundRecord | null>;
}

export class PrismaRefundsRepository implements RefundsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private client(tx?: PrismaTx): PrismaClient | PrismaTx {
    return tx ?? this.prisma;
  }

  async findByPaymentAndIdempotencyKey(
    paymentId: string,
    idempotencyKey: string,
    tx?: PrismaTx,
  ): Promise<RefundRecord | null> {
    return this.client(tx).refund.findUnique({
      where: {
        paymentId_idempotencyKey: { paymentId, idempotencyKey },
      },
    });
  }

  async findByProviderReference(
    provider: string,
    providerRefundReference: string,
    tx?: PrismaTx,
  ): Promise<RefundRecord | null> {
    return this.client(tx).refund.findUnique({
      where: {
        provider_providerRefundReference: {
          provider,
          providerRefundReference,
        },
      },
    });
  }

  async findByBookingId(bookingId: string): Promise<RefundRecord[]> {
    return this.prisma.refund.findMany({
      where: { bookingId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async findPendingByProvider(provider: string): Promise<RefundRecord[]> {
    return this.prisma.refund.findMany({
      where: { provider, refundStatus: 'PENDING' },
      orderBy: { createdAt: 'asc' },
    });
  }

  async lockPaymentRow(paymentId: string, tx: PrismaTx): Promise<void> {
    await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
  }

  async sumCommittedRefundsForPayment(
    paymentId: string,
    tx?: PrismaTx,
  ): Promise<number> {
    const agg = await this.client(tx).refund.aggregate({
      where: {
        paymentId,
        refundStatus: { in: ['PENDING', 'SUCCEEDED'] },
      },
      _sum: { amountMinor: true },
    });
    return agg._sum.amountMinor ?? 0;
  }

  async create(
    data: CreateRefundData,
    tx?: PrismaTx,
  ): Promise<RefundRecord> {
    return this.client(tx).refund.create({
      data: {
        paymentId: data.paymentId,
        bookingId: data.bookingId,
        amountMinor: data.amountMinor,
        currencyCode: data.currencyCode,
        provider: data.provider,
        providerRefundReference: data.providerRefundReference,
        refundStatus: data.refundStatus,
        idempotencyKey: data.idempotencyKey,
        reason: data.reason,
        ...(data.failureReason !== undefined
          ? { failureReason: data.failureReason }
          : {}),
      },
    });
  }

  async markSucceededIfPending(
    id: string,
    tx?: PrismaTx,
  ): Promise<RefundRecord | null> {
    const db = this.client(tx);
    const updated = await db.refund.updateMany({
      where: { id, refundStatus: 'PENDING' },
      data: { refundStatus: 'SUCCEEDED', failureReason: null },
    });
    if (updated.count === 0) {
      return null;
    }
    return db.refund.findUnique({ where: { id } });
  }

  async markFailedIfPending(
    id: string,
    failureReason: string | null,
    tx?: PrismaTx,
  ): Promise<RefundRecord | null> {
    const db = this.client(tx);
    const updated = await db.refund.updateMany({
      where: { id, refundStatus: 'PENDING' },
      data: { refundStatus: 'FAILED', failureReason },
    });
    if (updated.count === 0) {
      return null;
    }
    return db.refund.findUnique({ where: { id } });
  }
}
