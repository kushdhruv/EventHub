import { z } from 'zod';
import { isSupportedCurrencyCode } from '../../shared/money/money';

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().max(500).optional().nullable(),
    priceMinor: z.number().int().min(0),
    currencyCode: z
      .string()
      .trim()
      .toUpperCase()
      .refine(isSupportedCurrencyCode, 'Unsupported currency code')
      .default('INR'),
    capacity: z.number().int().positive(),
  })
  .strict();

export const generateSeatsSchema = z
  .object({
    section: z.string().trim().min(1).max(60).default('Main'),
    rows: z.array(z.string().trim().min(1).max(8)).min(1).max(26),
    seatsPerRow: z.number().int().min(1).max(50),
    categoryId: z.string().uuid().optional().nullable(),
  })
  .strict();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type GenerateSeatsInput = z.infer<typeof generateSeatsSchema>;
