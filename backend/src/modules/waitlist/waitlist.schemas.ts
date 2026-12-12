import { z } from 'zod';

export const waitlistEntryIdParamSchema = z.object({
  id: z.string().uuid('Valid waitlist entry ID is required'),
});

export const joinWaitlistSchema = z
  .object({
    tickets: z.number().int().min(1).max(10).default(1),
    categoryId: z.string().uuid().optional(),
  })
  .strict();

export type JoinWaitlistInput = z.infer<typeof joinWaitlistSchema>;
