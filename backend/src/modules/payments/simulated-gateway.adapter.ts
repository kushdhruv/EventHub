import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type {
  InitiatePaymentRequest,
  InitiatePaymentResponse,
  InitiateRefundRequest,
  InitiateRefundResponse,
  PaymentProviderAdapter,
  ProviderPaymentStatusResult,
  ProviderRefundStatusResult,
} from './payment-provider';

/**
 * Deterministic HMAC-capable payment adapter for local development and automated testing.
 * Real gateways (Stripe, Razorpay, etc.) implement the identical PaymentProviderAdapter contract.
 */
export class SimulatedGatewayAdapter implements PaymentProviderAdapter {
  public readonly providerName = 'SIMULATED_GATEWAY';
  private readonly statuses = new Map<string, ProviderPaymentStatusResult>();
  private readonly refundStatuses = new Map<string, ProviderRefundStatusResult>();

  constructor(private readonly webhookSecret: string) {}

  async initiatePayment(
    request: InitiatePaymentRequest,
  ): Promise<InitiatePaymentResponse> {
    const providerReference = `sim_${randomUUID()}`;
    this.statuses.set(providerReference, {
      providerReference,
      outcome: 'PENDING',
    });
    return {
      providerReference,
      checkoutUrl: `https://payments.eventhub.local/checkout/${providerReference}?bookingId=${request.bookingId}`,
    };
  }

  setSimulatedStatus(
    providerReference: string,
    outcome: 'PENDING' | 'SUCCEEDED' | 'FAILED',
    failureReason?: string,
  ): void {
    this.statuses.set(providerReference, {
      providerReference,
      outcome,
      ...(failureReason !== undefined ? { failureReason } : {}),
    });
  }

  async getPaymentStatus(
    providerReference: string,
  ): Promise<ProviderPaymentStatusResult> {
    return (
      this.statuses.get(providerReference) ?? {
        providerReference,
        outcome: 'PENDING',
      }
    );
  }

  async initiateRefund(
    _request: InitiateRefundRequest,
  ): Promise<InitiateRefundResponse> {
    const providerRefundReference = `simref_${randomUUID()}`;
    this.refundStatuses.set(providerRefundReference, {
      providerRefundReference,
      outcome: 'PENDING',
    });
    return {
      providerRefundReference,
      immediateOutcome: 'PENDING',
    };
  }

  setSimulatedRefundStatus(
    providerRefundReference: string,
    outcome: 'PENDING' | 'SUCCEEDED' | 'FAILED',
    failureReason?: string,
  ): void {
    this.refundStatuses.set(providerRefundReference, {
      providerRefundReference,
      outcome,
      ...(failureReason !== undefined ? { failureReason } : {}),
    });
  }

  async getRefundStatus(
    providerRefundReference: string,
  ): Promise<ProviderRefundStatusResult> {
    return (
      this.refundStatuses.get(providerRefundReference) ?? {
        providerRefundReference,
        outcome: 'PENDING',
      }
    );
  }

  signWebhookPayload(rawPayload: string): string {
    return createHmac('sha256', this.webhookSecret)
      .update(rawPayload)
      .digest('hex');
  }

  verifyWebhookSignature(rawPayload: string, signature: string): boolean {
    const expected = this.signWebhookPayload(rawPayload);
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(signature.trim(), 'utf8');
    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }
    return timingSafeEqual(expectedBuf, actualBuf);
  }
}
