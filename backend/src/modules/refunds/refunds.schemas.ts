import { z } from 'zod';

export const createRefundSchema = z
  .object({
    amountMinor: z
      .number()
      .int('amountMinor must be an integer')
      .positive('amountMinor must be positive')
      .optional(),
    reason: z
      .string()
      .trim()
      .min(2, 'Refund reason must be at least 2 characters')
      .max(255, 'Refund reason must not exceed 255 characters'),
  })
  .strict();

export type CreateRefundInput = z.infer<typeof createRefundSchema>;
