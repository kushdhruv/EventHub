import type { Request, Response } from 'express';
import type { Clock } from '../shared/clock/clock';

export function createHealthHandler(
  clock: Clock,
  checkDatabase: () => Promise<boolean>,
) {
  return async (_req: Request, res: Response): Promise<void> => {
    const dbUp = await checkDatabase();
    const statusCode = dbUp ? 200 : 503;

    res.status(statusCode).json({
      status: dbUp ? 'ok' : 'degraded',
      database: dbUp ? 'up' : 'down',
      timestamp: clock.now().toISOString(),
    });
  };
}
