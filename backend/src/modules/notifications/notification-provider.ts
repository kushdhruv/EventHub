export interface SendNotificationRequest {
  channel: 'EMAIL' | 'SMS';
  recipient: string;
  subject: string;
  body: string;
}

export interface NotificationProviderAdapter {
  readonly providerName: string;
  send(request: SendNotificationRequest): Promise<void>;
}

/**
 * Provider-independent in-memory notification adapter for development and testing.
 * Supports simulated provider failures to test outbox retry resilience.
 */
export class InMemoryNotificationAdapter implements NotificationProviderAdapter {
  public readonly providerName = 'IN_MEMORY_NOTIFICATION';
  public readonly sentMessages: SendNotificationRequest[] = [];
  private failNextSend = false;

  setFailNextSend(shouldFail: boolean): void {
    this.failNextSend = shouldFail;
  }

  async send(request: SendNotificationRequest): Promise<void> {
    if (this.failNextSend) {
      this.failNextSend = false;
      throw new Error('Notification provider temporarily unavailable');
    }
    this.sentMessages.push(request);
  }
}
