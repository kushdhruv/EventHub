import type { Clock } from '../clock/clock';
import type { OutboxEventRecord, OutboxRepository } from './outbox.repository';

export type OutboxHandler = (event: OutboxEventRecord) => Promise<void>;

export interface OutboxSweepResult {
  processedCount: number;
  publishedCount: number;
  failedCount: number;
}

/**
 * Reliable asynchronous outbox processor.
 * Dispatches committed domain events to downstream handlers (e.g. Notifications)
 * with retry backoff, isolating provider failures from core booking/payment commits.
 */
export class OutboxWorkerService {
  constructor(
    private readonly outboxRepository: OutboxRepository,
    private readonly clock: Clock,
    private readonly handlers: Record<string, OutboxHandler>,
    private readonly retryBaseDelayMs = 30_000,
  ) {}

  async processPendingOutbox(batchSize = 50): Promise<OutboxSweepResult> {
    const now = this.clock.now();
    const due = await this.outboxRepository.findDueEvents(now, batchSize);

    let publishedCount = 0;
    let failedCount = 0;

    for (const event of due) {
      const handler = this.handlers[event.eventType];
      if (!handler) {
        await this.outboxRepository.markPublished(event.id, this.clock.now());
        publishedCount += 1;
        continue;
      }

      try {
        await handler(event);
        await this.outboxRepository.markPublished(event.id, this.clock.now());
        publishedCount += 1;
      } catch (error) {
        const nextAttempts = event.attempts + 1;
        const backoffMs = this.retryBaseDelayMs * 2 ** (nextAttempts - 1);
        const nextRetryAt = new Date(this.clock.now().getTime() + backoffMs);
        const message =
          error instanceof Error ? error.message : 'Outbox handler failed';
        await this.outboxRepository.markFailed(
          event.id,
          nextAttempts,
          nextRetryAt,
          message,
        );
        failedCount += 1;
      }
    }

    return {
      processedCount: due.length,
      publishedCount,
      failedCount,
    };
  }
}
