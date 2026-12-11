const CURRENCY_DIGITS: Record<string, number> = {
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
};

export function getMinorUnitDigits(currencyCode: string): number {
  return CURRENCY_DIGITS[currencyCode.toUpperCase()] ?? 2;
}

export function formatMinorMoney(
  amountMinor: number,
  currencyCode: string,
  locale = 'en-IN',
): string {
  const digits = getMinorUnitDigits(currencyCode);
  const divisor = 10 ** digits;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amountMinor / divisor);
}

export function majorToMinor(majorAmount: number, currencyCode = 'INR'): number {
  const digits = getMinorUnitDigits(currencyCode);
  return Math.round(majorAmount * 10 ** digits);
}
