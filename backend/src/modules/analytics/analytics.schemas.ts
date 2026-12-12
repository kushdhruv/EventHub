import { z } from 'zod';
import { isSupportedCurrencyCode } from '../../shared/money/money';

export const trackAnalyticsSchema = z
  .object({
    eventType: z.enum(['EVENT_IMPRESSION', 'EVENT_VIEW', 'SEARCH_QUERY']),
    eventId: z.string().uuid().optional(),
    category: z.string().trim().max(100).optional(),
    queryText: z.string().trim().max(200).optional(),
  })
  .strict();

export const recommendationsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(12).default(4),
  displayCurrency: z
    .string()
    .trim()
    .toUpperCase()
    .refine(isSupportedCurrencyCode, 'Unsupported currency code')
    .optional(),
});

export type TrackAnalyticsInput = z.infer<typeof trackAnalyticsSchema>;
