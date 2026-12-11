import { describe, expect, it } from 'vitest';
import { Money, getCurrencyMetadata } from '../../src/shared/money/money';

describe('Money and currency metadata', () => {
  it('creates exact minor-unit money and preserves currency', () => {
    const price = Money.ofMinor(49900, 'INR');

    expect(price.amountMinor).toBe(49900);
    expect(price.currencyCode).toBe('INR');
  });

  it('rejects fractional minor units and negative amounts', () => {
    expect(() => Money.ofMinor(10.5, 'INR')).toThrow();
    expect(() => Money.ofMinor(-100, 'INR')).toThrow();
  });

  it('rejects unsupported currency codes', () => {
    expect(() => Money.ofMinor(100, 'XYZ' as never)).toThrow(/Unsupported currency/);
  });

  it('multiplies by positive integer quantity accurately', () => {
    const unit = Money.ofMinor(15050, 'INR');
    const total = unit.multiply(3);

    expect(total.amountMinor).toBe(45150);
    expect(total.currencyCode).toBe('INR');
  });

  it('adds money of matching currency and rejects overflow', () => {
    const a = Money.ofMinor(1000, 'INR');
    const b = Money.ofMinor(2500, 'INR');
    expect(a.add(b).amountMinor).toBe(3500);

    expect(() => Money.ofMinor(Number.MAX_SAFE_INTEGER, 'INR').multiply(2)).toThrow(
      /overflow/i,
    );
    expect(() => Money.ofMinor(Number.MAX_SAFE_INTEGER, 'INR').add(a)).toThrow(
      /overflow/i,
    );
  });

  it('rejects adding money of different currencies', () => {
    const inr = Money.ofMinor(1000, 'INR');
    const usd = Money.ofMinor(1000, 'USD');

    expect(() => inr.add(usd)).toThrow(/currency mismatch/i);
  });

  it('formats money using currency metadata minor units', () => {
    const meta = getCurrencyMetadata('INR');
    expect(meta.minorUnitDigits).toBe(2);

    const formatted = Money.ofMinor(150000, 'INR').format('en-IN');
    expect(formatted).toContain('1,500.00');
  });
});
