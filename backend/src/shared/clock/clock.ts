/**
 * Injectable time abstraction so all time-sensitive domain rules
 * (event start cutoffs, JWT timestamps, booking/expiry checks) are deterministic and testable.
 */
export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class FixedClock implements Clock {
  private currentMs: number;

  constructor(initialTime: Date) {
    this.currentMs = initialTime.getTime();
  }

  now(): Date {
    return new Date(this.currentMs);
  }

  setNow(nextTime: Date): void {
    this.currentMs = nextTime.getTime();
  }

  advanceMs(deltaMs: number): void {
    this.currentMs += deltaMs;
  }
}
