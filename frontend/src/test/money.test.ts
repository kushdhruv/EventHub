import { describe, expect, it } from 'vitest';
import { formatMinorMoney, majorToMinor } from '../lib/money';

describe('Frontend money formatting', () => {
  it('formats minor units using currency metadata', () => {
    expect(formatMinorMoney(150000, 'INR')).toContain('1,500.00');
    expect(formatMinorMoney(2500, 'USD', 'en-US')).toBe('$25.00');
    expect(majorToMinor(499.5, 'INR')).toBe(49950);
  });
});
