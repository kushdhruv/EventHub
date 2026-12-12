import { Router, type Request, type Response } from 'express';
import {
  getCurrencyMetadata,
  isSupportedCurrencyCode,
  type SupportedCurrencyCode,
} from './money';

export interface CurrencyRateEntry {
  code: SupportedCurrencyCode;
  symbol: string;
  minorUnitDigits: number;
  ratePerUsd: number;
}

const DEFAULT_RATES_PER_USD: Record<SupportedCurrencyCode, number> = {
  USD: 1,
  INR: 85,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 150,
};

/**
 * Provides deterministic cross-currency display conversion while keeping event
 * and payment settlement strictly in the canonical minor-unit currency.
 */
export class CurrencyService {
  listSupportedCurrencies(): CurrencyRateEntry[] {
    return (Object.keys(DEFAULT_RATES_PER_USD) as SupportedCurrencyCode[]).map(
      (code) => {
        const meta = getCurrencyMetadata(code);
        return {
          code,
          symbol: meta.symbol,
          minorUnitDigits: meta.minorUnitDigits,
          ratePerUsd: DEFAULT_RATES_PER_USD[code],
        };
      },
    );
  }

  convertMinor(
    amountMinor: number,
    fromCurrency: string,
    toCurrency: string,
  ): { amountMinor: number; currencyCode: SupportedCurrencyCode } {
    const fromCode = fromCurrency.toUpperCase();
    const toCode = toCurrency.toUpperCase();
    if (!isSupportedCurrencyCode(fromCode) || !isSupportedCurrencyCode(toCode)) {
      throw new Error(`Unsupported currency conversion: ${fromCurrency} -> ${toCurrency}`);
    }
    if (fromCode === toCode) {
      return { amountMinor, currencyCode: toCode };
    }

    const fromMeta = getCurrencyMetadata(fromCode);
    const toMeta = getCurrencyMetadata(toCode);
    const majorFrom = amountMinor / 10 ** fromMeta.minorUnitDigits;
    const majorUsd = majorFrom / DEFAULT_RATES_PER_USD[fromCode];
    const majorTo = majorUsd * DEFAULT_RATES_PER_USD[toCode];
    const minorTo = Math.round(majorTo * 10 ** toMeta.minorUnitDigits);

    return {
      amountMinor: Math.max(0, minorTo),
      currencyCode: toCode,
    };
  }
}

export function createCurrenciesRouter(currencyService: CurrencyService): Router {
  const router = Router();
  router.get('/', (_req: Request, res: Response) => {
    res.status(200).json({ currencies: currencyService.listSupportedCurrencies() });
  });
  return router;
}
