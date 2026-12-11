import { describe, expect, it } from 'vitest';
import { SimulatedGatewayAdapter } from '../../src/modules/payments/simulated-gateway.adapter';

describe('SimulatedGatewayAdapter', () => {
  it('signs and verifies webhook payloads via HMAC-SHA256 and tracks simulated payment/refund states', async () => {
    const adapter = new SimulatedGatewayAdapter('super-secret-webhook-key');
    const payload = JSON.stringify({
      eventId: 'wh-1',
      eventType: 'payment.succeeded',
      providerReference: 'sim_123',
    });

    const sig = adapter.signWebhookPayload(payload);
    expect(adapter.verifyWebhookSignature(payload, sig)).toBe(true);
    expect(adapter.verifyWebhookSignature(payload, 'invalid-signature')).toBe(false);
    expect(adapter.verifyWebhookSignature(`${payload} `, sig)).toBe(false);

    const init = await adapter.initiatePayment({
      bookingId: 'bk-1',
      amountMinor: 50000,
      currencyCode: 'INR',
      idempotencyKey: 'key-1',
    });
    expect((await adapter.getPaymentStatus(init.providerReference)).outcome).toBe('PENDING');

    adapter.setSimulatedStatus(init.providerReference, 'SUCCEEDED');
    expect((await adapter.getPaymentStatus(init.providerReference)).outcome).toBe('SUCCEEDED');

    const refundInit = await adapter.initiateRefund({
      paymentReference: init.providerReference,
      amountMinor: 25000,
      currencyCode: 'INR',
      idempotencyKey: 'ref-1',
      reason: 'Partial refund',
    });
    expect(refundInit.providerRefundReference).toBeTruthy();
    expect(
      (await adapter.getRefundStatus(refundInit.providerRefundReference)).outcome,
    ).toBe('PENDING');
  });
});
