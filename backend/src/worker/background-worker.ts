import type { ExpirySweepResult } from '../modules/bookings/reservation-expiry.service';
import type { OutboxSweepResult } from '../shared/events/outbox-worker.service';
import type { AppLogger } from '../shared/logging/logger';

export interface WorkerTickReport {
  skipped: boolean;
  expiredCount?: number;
  publishedOutboxCount?: number;
  failedOutboxCount?: number;
  error?: string;
}

export interface ExpiryRunnerPort {
  expireExpiredReservations(batchSize?: number): Promise<ExpirySweepResult>;
}

export interface OutboxRunnerPort {
  processPendingOutbox(batchSize?: number): Promise<OutboxSweepResult>;
}

/**
 * Persistent background sweep runner executing reservation expiry and
 * transactional outbox delivery on a non-overlapping schedule.
 */
export class BackgroundWorkerRunner {
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<WorkerTickReport> | null = null;
  private stopped = false;

  constructor(
    private readonly expiryService: ExpiryRunnerPort,
    private readonly outboxWorker: OutboxRunnerPort,
    private readonly logger: AppLogger,
    private readonly pollIntervalMs = 5000,
  ) {}

  start(): void {
    if (this.timer) return;
    this.stopped = false;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.pollIntervalMs);
    this.timer.unref?.();
    this.logger.info(
      { pollIntervalMs: this.pollIntervalMs },
      'Background worker started',
    );
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await this.inFlight;
    }
    this.logger.info('Background worker stopped');
  }

  async runOnce(): Promise<WorkerTickReport> {
    if (this.inFlight || this.stopped) {
      return { skipped: true };
    }

    const work = (async (): Promise<WorkerTickReport> => {
      try {
        const expiry = await this.expiryService.expireExpiredReservations();
        const outbox = await this.outboxWorker.processPendingOutbox();

        if (
          expiry.expiredCount > 0 ||
          outbox.publishedCount > 0 ||
          outbox.failedCount > 0
        ) {
          this.logger.info(
            {
              expiredCount: expiry.expiredCount,
              publishedOutboxCount: outbox.publishedCount,
              failedOutboxCount: outbox.failedCount,
            },
            'Background worker sweep completed',
          );
        }

        return {
          skipped: false,
          expiredCount: expiry.expiredCount,
          publishedOutboxCount: outbox.publishedCount,
          failedOutboxCount: outbox.failedCount,
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Background sweep failed';
        this.logger.error({ err: error }, 'Background worker sweep failed');
        return {
          skipped: false,
          error: message,
        };
      } finally {
        this.inFlight = null;
      }
    })();

    this.inFlight = work;
    return work;
  }
}
