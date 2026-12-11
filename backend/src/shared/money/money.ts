export interface CurrencyMetadata {
  code: SupportedCurrencyCode;
  minorUnitDigits: number;
  symbol: string;
}

const CURRENCY_REGISTRY = {
  INR: { code: 'INR', minorUnitDigits: 2, symbol: '₹' },
  USD: { code: 'USD', minorUnitDigits: 2, symbol: '$' },
  EUR: { code: 'EUR', minorUnitDigits: 2, symbol: '€' },
  GBP: { code: 'GBP', minorUnitDigits: 2, symbol: '£' },
  JPY: { code: 'JPY', minorUnitDigits: 0, symbol: '¥' },
} as const satisfies Record<string, { code: string; minorUnitDigits: number; symbol: string }>;

export type SupportedCurrencyCode = keyof typeof CURRENCY_REGISTRY;

export function isSupportedCurrencyCode(code: string): code is SupportedCurrencyCode {
  return Object.prototype.hasOwnProperty.call(CURRENCY_REGISTRY, code);
}

export function getCurrencyMetadata(code: string): CurrencyMetadata {
  if (!isSupportedCurrencyCode(code)) {
    throw new Error(`Unsupported currency code: ${code}`);
  }
  return CURRENCY_REGISTRY[code];
}

/**
 * Exact integer minor-unit money value object.
 * Prevents floating-point arithmetic drift and enforces explicit currency awareness.
 */
export class Money {
  public readonly amountMinor: number;
  public readonly currencyCode: SupportedCurrencyCode;

  private constructor(amountMinor: number, currencyCode: SupportedCurrencyCode) {
    this.amountMinor = amountMinor;
    this.currencyCode = currencyCode;
  }

  static ofMinor(amountMinor: number, currencyCode: string): Money {
    if (!isSupportedCurrencyCode(currencyCode)) {
      throw new Error(`Unsupported currency code: ${currencyCode}`);
    }
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
      throw new Error('Money amountMinor must be a non-negative safe integer');
    }
    return new Money(amountMinor, currencyCode);
  }

  multiply(quantity: number): Money {
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      throw new Error('Multiplier must be a non-negative safe integer');
    }
    const product = this.amountMinor * quantity;
    if (!Number.isSafeInteger(product)) {
      throw new Error('Money multiplication overflowed safe integer range');
    }
    return new Money(product, this.currencyCode);
  }

  add(other: Money): Money {
    if (this.currencyCode !== other.currencyCode) {
      throw new Error(
        `Currency mismatch: cannot add ${this.currencyCode} and ${other.currencyCode}`,
      );
    }
    const sum = this.amountMinor + other.amountMinor;
    if (!Number.isSafeInteger(sum)) {
      throw new Error('Money addition overflowed safe integer range');
    }
    return new Money(sum, this.currencyCode);
  }

  format(locale = 'en-IN'): string {
    const meta = getCurrencyMetadata(this.currencyCode);
    const divisor = 10 ** meta.minorUnitDigits;
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: meta.code,
      minimumFractionDigits: meta.minorUnitDigits,
      maximumFractionDigits: meta.minorUnitDigits,
    }).format(this.amountMinor / divisor);
  }
}
