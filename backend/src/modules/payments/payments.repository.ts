import type { PaymentStatus, PrismaClient } from '@prisma/client';
import type { PrismaTx } from '../inventory/inventory.service';

export interface PaymentRecord {
  id: string;
  bookingId: string;
  provider: string;
  providerReference: string | null;
  amountMinor: number;
  currencyCode: string;
  paymentStatus: PaymentStatus;
  idempotencyKey: string;
  failureReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePaymentData {
  bookingId: string;
  provider: string;
  providerReference: string | null;
  amountMinor: number;
  currencyCode: string;
  paymentStatus: PaymentStatus;
  idempotencyKey: string;
}

export interface PaymentsRepository {
  findByBookingAndIdempotencyKey(
    bookingId: string,
    idempotencyKey: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null>;
  findByProviderReference(
    provider: string,
    providerReference: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null>;
  findByBookingId(bookingId: string, tx?: PrismaTx): Promise<PaymentRecord[]>;
  create(data: CreatePaymentData, tx?: PrismaTx): Promise<PaymentRecord>;
  markSucceededIfPending(
    id: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null>;
  markFailedIfPending(
    id: string,
    failureReason: string | null,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null>;
}

export class PrismaPaymentsRepository implements PaymentsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private client(tx?: PrismaTx): PrismaClient | PrismaTx {
    return tx ?? this.prisma;
  }

  async findByBookingAndIdempotencyKey(
    bookingId: string,
    idempotencyKey: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null> {
    return this.client(tx).payment.findUnique({
      where: {
        bookingId_idempotencyKey: { bookingId, idempotencyKey },
      },
    });
  }

  async findByProviderReference(
    provider: string,
    providerReference: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null> {
    return this.client(tx).payment.findUnique({
      where: {
        provider_providerReference: { provider, providerReference },
      },
    });
  }

  async findByBookingId(
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord[]> {
    return this.client(tx).payment.findMany({
      where: { bookingId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  async create(
    data: CreatePaymentData,
    tx?: PrismaTx,
  ): Promise<PaymentRecord> {
    return this.client(tx).payment.create({
      data,
    });
  }

  async markSucceededIfPending(
    id: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null> {
    const db = this.client(tx);
    const updated = await db.payment.updateMany({
      where: { id, paymentStatus: 'PENDING' },
      data: { paymentStatus: 'SUCCEEDED', failureReason: null },
    });
    if (updated.count === 0) {
      return null;
    }
    return db.payment.findUnique({ where: { id } });
  }

  async markFailedIfPending(
    id: string,
    failureReason: string | null,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null> {
    const db = this.client(tx);
    const updated = await db.payment.updateMany({
      where: { id, paymentStatus: 'PENDING' },
      data: { paymentStatus: 'FAILED', failureReason },
    });
    if (updated.count === 0) {
      return null;
    }
    return db.payment.findUnique({ where: { id } });
  }
}
