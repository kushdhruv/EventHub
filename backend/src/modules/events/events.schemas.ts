import { z } from 'zod';
import { isSupportedCurrencyCode } from '../../shared/money/money';

export const uuidParamSchema = z.object({
  id: z.string().uuid('Valid event ID is required'),
});

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isSupportedCurrencyCode, 'Unsupported currency code');

export const createEventSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, 'Event code must be at least 2 characters')
      .max(64, 'Event code must not exceed 64 characters'),
    name: z
      .string()
      .trim()
      .min(2, 'Event name must be at least 2 characters')
      .max(200, 'Event name must not exceed 200 characters'),
    description: z
      .string()
      .trim()
      .max(1000, 'Description must not exceed 1000 characters')
      .optional()
      .nullable(),
    venue: z
      .string()
      .trim()
      .min(2, 'Venue must be at least 2 characters')
      .max(200, 'Venue must not exceed 200 characters'),
    category: z
      .string()
      .trim()
      .min(2, 'Category must be at least 2 characters')
      .max(100, 'Category must not exceed 100 characters'),
    startsAt: z.coerce.date({ invalid_type_error: 'Valid startsAt timestamp is required' }),
    priceMinor: z.number().int().min(0, 'priceMinor must be non-negative'),
    currencyCode: currencySchema.default('INR'),
    seatsAvailable: z.number().int().min(0, 'seatsAvailable must be non-negative'),
  })
  .strict();

// General update endpoint strictly forbids modifying seatsAvailable.
export const updateEventSchema = z
  .object({
    name: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(1000).optional().nullable(),
    venue: z.string().trim().min(2).max(200).optional(),
    category: z.string().trim().min(2).max(100).optional(),
    startsAt: z.coerce.date().optional(),
    priceMinor: z.number().int().min(0).optional(),
    currencyCode: currencySchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field must be provided',
  });

export const addInventorySchema = z
  .object({
    additionalSeats: z
      .number()
      .int()
      .positive('additionalSeats must be a positive integer'),
  })
  .strict();

export const searchEventsQuerySchema = z.object({
  q: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).optional(),
  venue: z.string().trim().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  startsFrom: z.coerce.date().optional(),
  startsTo: z.coerce.date().optional(),
  minPriceMinor: z.coerce.number().int().min(0).optional(),
  maxPriceMinor: z.coerce.number().int().min(0).optional(),
  includePast: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  sortBy: z
    .enum(['startsAt', 'priceMinor', 'name', 'createdAt'])
    .default('startsAt'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
  displayCurrency: currencySchema.optional(),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type SearchEventsQuery = z.infer<typeof searchEventsQuerySchema>;
