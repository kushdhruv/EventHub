import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../../src/shared/logging/logger';
import { BackgroundWorkerRunner } from '../../src/worker/background-worker';

describe('BackgroundWorkerRunner', () => {
  it('runs reservation expiry and outbox processing in a single cycle and prevents overlapping ticks', async () => {
    let resolveExpiry!: () => void;
    const expiryPromise = new Promise<{ expiredCount: number; expiredBookingIds: string[] }>(
      (resolve) => {
        resolveExpiry = () => resolve({ expiredCount: 2, expiredBookingIds: ['b1', 'b2'] });
      },
    );

    const expireSpy = vi.fn().mockReturnValue(expiryPromise);
    const outboxSpy = vi.fn().mockResolvedValue({
      processedCount: 3,
      publishedCount: 3,
      failedCount: 0,
    });

    const runner = new BackgroundWorkerRunner(
      { expireExpiredReservations: expireSpy },
      { processPendingOutbox: outboxSpy },
      createLogger('silent'),
      1000,
    );

    // Overlapping ticks while first is in flight must skip cleanly
    const tick1 = runner.runOnce();
    const tick2 = runner.runOnce();

    expect(expireSpy).toHaveBeenCalledTimes(1);
    resolveExpiry();

    const [res1, res2] = await Promise.all([tick1, tick2]);
    expect(res1.skipped).toBe(false);
    expect(res1.expiredCount).toBe(2);
    expect(res1.publishedOutboxCount).toBe(3);
    expect(res2.skipped).toBe(true);
    expect(outboxSpy).toHaveBeenCalledTimes(1);
  });

  it('isolates exceptions without crashing the worker loop', async () => {
    const runner = new BackgroundWorkerRunner(
      { expireExpiredReservations: vi.fn().mockRejectedValue(new Error('DB glitch')) },
      { processPendingOutbox: vi.fn() },
      createLogger('silent'),
      1000,
    );

    const res = await runner.runOnce();
    expect(res.skipped).toBe(false);
    expect(res.error).toContain('DB glitch');
  });
});
