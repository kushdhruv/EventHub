import type { DestinationStream, LevelWithSilent, Logger } from 'pino';
import pino from 'pino';

const REDACT_PATHS = [
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'jwt',
  'secret',
  'authorization',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.authorization',
  'req.headers.authorization',
  'headers.authorization',
];

export type AppLogger = Logger;

export function createLogger(
  level: LevelWithSilent = 'info',
  destination?: DestinationStream,
): AppLogger {
  const options: pino.LoggerOptions = {
    level,
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
    base: {
      service: 'eventhub-backend',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  };

  return destination ? pino(options, destination) : pino(options);
}

export function createRequestLogger(logger: AppLogger, requestId: string): AppLogger {
  return logger.child({ requestId });
}
