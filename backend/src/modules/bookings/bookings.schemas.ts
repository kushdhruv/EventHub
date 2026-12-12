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
  })
  .strict();

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
