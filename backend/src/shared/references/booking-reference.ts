import { randomInt } from 'node:crypto';

const REF_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generates an unambiguous short human-readable booking reference (e.g., EH-K7M4P9).
 */
export function generateBookingReference(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += REF_ALPHABET[randomInt(0, REF_ALPHABET.length)]!;
  }
  return `EH-${code}`;
}

/**
 * Returns the stored friendly reference code, or a deterministic short code
 * fallback derived from UUID prefixes so raw internal UUIDs never appear in UI text.
 */
export function formatBookingReference(
  bookingId: string,
  referenceCode?: string | null,
): string {
  if (referenceCode && referenceCode.trim().length > 0) {
    return referenceCode.trim().toUpperCase();
  }
  const compact = bookingId.replace(/-/g, '').slice(0, 6).toUpperCase();
  return `EH-${compact}`;
}
