import { describe, expect, it } from 'vitest';
import { QrTokenService } from '../../src/modules/ticketing/qr-token';
import { UnauthorizedError } from '../../src/shared/errors/app-error';

describe('QrTokenService', () => {
  const qr = new QrTokenService('qr-signing-secret-at-least-32-chars-long');

  it('generates and verifies signed QR tokens without exposing PII or raw booking IDs', () => {
    const token = qr.sign({
      ticketId: 'tkt-uuid-1',
      uniqueTicketCode: 'TKT-ABC12345',
      eventId: 'ev-uuid-1',
    });

    const decodedText = Buffer.from(token.split('.')[0]!, 'base64url').toString('utf8');
    expect(decodedText).not.toContain('email');
    expect(decodedText).not.toContain('bookingId');

    const verified = qr.verify(token);
    expect(verified).toEqual({
      ticketId: 'tkt-uuid-1',
      uniqueTicketCode: 'TKT-ABC12345',
      eventId: 'ev-uuid-1',
    });
  });

  it('rejects tampered or malformed QR tokens', () => {
    const token = qr.sign({
      ticketId: 'tkt-uuid-1',
      uniqueTicketCode: 'TKT-ABC12345',
      eventId: 'ev-uuid-1',
    });

    expect(() => qr.verify(`${token}x`)).toThrow(UnauthorizedError);
    expect(() => qr.verify('invalid-token')).toThrow(UnauthorizedError);
  });
});
