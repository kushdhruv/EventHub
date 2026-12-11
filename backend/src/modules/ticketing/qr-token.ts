import { createHmac, timingSafeEqual } from 'node:crypto';
import { UnauthorizedError } from '../../shared/errors/app-error';

export interface QrTicketPayload {
  ticketId: string;
  uniqueTicketCode: string;
  eventId: string;
}

/**
 * Signs and verifies compact QR payloads with HMAC-SHA256.
 * Contains only ticket/event identifiers—never user PII or raw booking IDs.
 */
export class QrTokenService {
  constructor(private readonly secret: string) {}

  sign(payload: QrTicketPayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const sig = createHmac('sha256', this.secret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  verify(token: string): QrTicketPayload {
    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new UnauthorizedError('Invalid QR ticket token');
    }
    const [encoded, sig] = parts;
    const expectedSig = createHmac('sha256', this.secret)
      .update(encoded)
      .digest('base64url');

    const actualBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      actualBuf.length !== expectedBuf.length ||
      !timingSafeEqual(actualBuf, expectedBuf)
    ) {
      throw new UnauthorizedError('Invalid QR ticket signature');
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as Partial<QrTicketPayload>;
      if (
        typeof parsed.ticketId !== 'string' ||
        typeof parsed.uniqueTicketCode !== 'string' ||
        typeof parsed.eventId !== 'string'
      ) {
        throw new UnauthorizedError('Invalid QR ticket payload');
      }
      return {
        ticketId: parsed.ticketId,
        uniqueTicketCode: parsed.uniqueTicketCode,
        eventId: parsed.eventId,
      };
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        throw error;
      }
      throw new UnauthorizedError('Malformed QR ticket payload');
    }
  }
}
