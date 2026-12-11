import { describe, expect, it } from 'vitest';
import { FixedClock, SystemClock } from '../../src/shared/clock/clock';

describe('Clock abstraction', () => {
  it('SystemClock returns current Date instance', () => {
    const clock = new SystemClock();
    const before = Date.now();
    const now = clock.now();
    const after = Date.now();

    expect(now).toBeInstanceOf(Date);
    expect(now.getTime()).toBeGreaterThanOrEqual(before);
    expect(now.getTime()).toBeLessThanOrEqual(after);
  });

  it('FixedClock returns deterministic defensive copies and supports advancing time', () => {
    const initial = new Date('2026-12-20T10:00:00.000Z');
    const clock = new FixedClock(initial);

    const first = clock.now();
    first.setFullYear(2030);

    expect(clock.now().toISOString()).toBe('2026-12-20T10:00:00.000Z');

    clock.advanceMs(60_000);
    expect(clock.now().toISOString()).toBe('2026-12-20T10:01:00.000Z');

    clock.setNow(new Date('2026-12-21T08:00:00.000Z'));
    expect(clock.now().toISOString()).toBe('2026-12-21T08:00:00.000Z');
  });
});
