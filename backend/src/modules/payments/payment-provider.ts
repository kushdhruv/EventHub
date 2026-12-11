export interface InitiatePaymentRequest {
  bookingId: string;
  amountMinor: number;
  currencyCode: string;
  idempotencyKey: string;
}

export interface InitiatePaymentResponse {
  providerReference: string;
  checkoutUrl: string;
}

export type ProviderPaymentOutcome = 'PENDING' | 'SUCCEEDED' | 'FAILED';

export interface ProviderPaymentStatusResult {
  providerReference: string;
  outcome: ProviderPaymentOutcome;
  failureReason?: string;
}

/**
 * Provider-independent payment gateway contract.
 * Business services depend exclusively on this interface rather than vendor SDKs.
 */
export interface PaymentProviderAdapter {
  readonly providerName: string;
  initiatePayment(
    request: InitiatePaymentRequest,
  ): Promise<InitiatePaymentResponse>;
  getPaymentStatus(
    providerReference: string,
  ): Promise<ProviderPaymentStatusResult>;
  verifyWebhookSignature(rawPayload: string, signature: string): boolean;
}
