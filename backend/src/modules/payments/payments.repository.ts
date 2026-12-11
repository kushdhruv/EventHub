import type { PaymentStatus, PrismaClient } from '@prisma/client';
import { Prisma } from '@prisma/client';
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

export interface RecordWebhookInput {
  provider: string;
  providerEventId: string;
  eventType: string;
  providerReference: string | null;
  payloadHash: string;
  processedAt: Date;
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
  findLatestSucceededByBookingId(
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null>;
  findPendingByProvider(provider: string): Promise<PaymentRecord[]>;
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
  tryRecordWebhookEvent(
    data: RecordWebhookInput,
    tx?: PrismaTx,
  ): Promise<boolean>;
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

  async findLatestSucceededByBookingId(
    bookingId: string,
    tx?: PrismaTx,
  ): Promise<PaymentRecord | null> {
    return this.client(tx).payment.findFirst({
      where: { bookingId, paymentStatus: 'SUCCEEDED' },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async findPendingByProvider(provider: string): Promise<PaymentRecord[]> {
    return this.prisma.payment.findMany({
      where: { provider, paymentStatus: 'PENDING' },
      orderBy: { createdAt: 'asc' },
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

  async tryRecordWebhookEvent(
    data: RecordWebhookInput,
    tx?: PrismaTx,
  ): Promise<boolean> {
    try {
      await this.client(tx).webhookEvent.create({
        data,
      });
      return true;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return false;
      }
      throw error;
    }
  }
}
