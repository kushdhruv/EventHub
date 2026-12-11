import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import type { OutboxEventRecord } from '../../shared/events/outbox.repository';
import type { NotificationProviderAdapter } from './notification-provider';
import type {
  NotificationRecord,
  NotificationsRepository,
} from './notifications.repository';

function buildTemplate(
  event: OutboxEventRecord,
  recipientName: string,
): { subject: string; body: string } | null {
  if (event.eventType === 'booking.confirmed') {
    const tickets = Number(event.payload.tickets ?? 1);
    const bookingId = String(event.payload.bookingId ?? event.aggregateId);
    return {
      subject: 'EventHub Booking Confirmed',
      body: `Hi ${recipientName}, your booking ${bookingId} for ${tickets} ticket(s) is confirmed.`,
    };
  }
  if (event.eventType === 'booking.cancelled') {
    const bookingId = String(event.payload.bookingId ?? event.aggregateId);
    return {
      subject: 'EventHub Booking Cancelled',
      body: `Hi ${recipientName}, your booking ${bookingId} has been cancelled and tickets invalidated.`,
    };
  }
  return null;
}

export class NotificationsService {
  constructor(
    private readonly notificationsRepository: NotificationsRepository,
    private readonly providerAdapter: NotificationProviderAdapter,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
  ) {}

  async handleOutboxEvent(event: OutboxEventRecord): Promise<void> {
    const userId = event.payload.userId;
    if (typeof userId !== 'string') {
      return;
    }

    const user = await this.notificationsRepository.findUserEmailAndName(userId);
    if (!user) {
      return;
    }

    const template = buildTemplate(event, user.name);
    if (!template) {
      return;
    }

    const deduplicationKey = `${event.eventType}:${event.aggregateId}:EMAIL`;
    const record =
      await this.notificationsRepository.createOrGetByDeduplicationKey({
        userId,
        eventType: event.eventType,
        channel: 'EMAIL',
        recipient: user.email,
        subject: template.subject,
        body: template.body,
        deduplicationKey,
      });

    if (record.status === 'SENT') {
      return;
    }

    const nextAttempts = record.attempts + 1;
    try {
      await this.providerAdapter.send({
        channel: 'EMAIL',
        recipient: record.recipient,
        subject: record.subject,
        body: record.body,
      });
      await this.notificationsRepository.markSent(
        record.id,
        this.clock.now(),
        nextAttempts,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Notification delivery failed';
      await this.notificationsRepository.markFailed(
        record.id,
        nextAttempts,
        message,
      );
      throw error;
    }
  }

  async listUserNotifications(
    subject: AuthSubject,
  ): Promise<NotificationRecord[]> {
    this.authz.assertCan(subject, 'notification:read');
    return this.notificationsRepository.findByUserId(subject.userId);
  }
}
