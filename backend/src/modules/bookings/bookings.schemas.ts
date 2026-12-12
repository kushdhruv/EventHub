import { z } from 'zod';

export const bookingIdParamSchema = z.object({
  id: z.string().uuid('Valid booking ID is required'),
});

export const createBookingSchema = z
  .object({
    eventId: z.string().uuid('Valid eventId is required'),
    tickets: z
      .number()
      .int('tickets must be a whole number')
      .positive('tickets must be at least 1'),
    categoryId: z.string().uuid('Valid categoryId is required').optional(),
    seatIds: z
      .array(z.string().uuid('Each seatId must be a valid UUID'))
      .min(1)
      .max(20)
      .optional(),
  })
  .strict();

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
