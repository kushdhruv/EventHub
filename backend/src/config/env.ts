import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().trim().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().trim().min(1).default('1h'),
  CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:5173'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  RESERVATION_TTL_SECONDS: z.coerce.number().int().min(30).max(86400).default(900),
  PAYMENT_WEBHOOK_SECRET: z
    .string()
    .min(16, 'PAYMENT_WEBHOOK_SECRET must be at least 16 characters long')
    .default('dev-webhook-secret-change-in-production'),
  QR_SIGNING_SECRET: z
    .string()
    .min(16, 'QR_SIGNING_SECRET must be at least 16 characters long')
    .default('dev-qr-signing-secret-change-in-production'),
  ENABLE_BACKGROUND_WORKER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  WORKER_POLL_INTERVAL_MS: z.coerce.number().int().min(500).max(300_000).default(5000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100_000).default(100),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
  WEBHOOK_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100_000).default(300),
});

export type EnvConfig = z.infer<typeof envSchema>;

/**
 * Validates environment variables at startup using Zod.
 * Throws a descriptive Error if any required variable is missing or malformed.
 */
export function parseEnv(rawEnv: Record<string, string | undefined>): EnvConfig {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return result.data;
}
