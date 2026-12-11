import { randomBytes, randomUUID } from 'node:crypto';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error';
import type { PrismaTx } from '../inventory/inventory.service';
import type { BookingPaymentCoordinator } from '../payments/payments.service';
import type { QrTokenService } from './qr-token';
import type {
  CreateTicketData,
  TicketRecord,
  TicketingRepository,
} from './ticketing.repository';

export interface BookingTicketingPort {
  issueTicketsForBooking(
    params: {
      bookingId: string;
      eventId: string;
      userId: string;
      tickets: number;
    },
    tx?: PrismaTx,
  ): Promise<TicketRecord[]>;
  cancelTicketsForBooking(
    bookingId: string,
    cancelledAt: Date,
    tx?: PrismaTx,
  ): Promise<number>;
}

function generateTicketCode(): string {
  return `TKT-${randomBytes(5).toString('hex').toUpperCase()}`;
}

export class TicketingService implements BookingTicketingPort {
  constructor(
    private readonly ticketingRepository: TicketingRepository,
    private readonly qrTokenService: QrTokenService,
    private readonly bookingCoordinator: BookingPaymentCoordinator,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
  ) {}

  async issueTicketsForBooking(
    params: {
      bookingId: string;
      eventId: string;
      userId: string;
      tickets: number;
    },
    tx?: PrismaTx,
  ): Promise<TicketRecord[]> {
    const existing = await this.ticketingRepository.findByBookingId(
      params.bookingId,
      tx,
    );
    if (existing.length > 0) {
      return existing;
    }

    const issuedAt = this.clock.now();
    const records: CreateTicketData[] = [];
    for (let i = 1; i <= params.tickets; i += 1) {
      const id = randomUUID();
      const uniqueTicketCode = generateTicketCode();
      const qrPayloadToken = this.qrTokenService.sign({
        ticketId: id,
        uniqueTicketCode,
        eventId: params.eventId,
      });
      records.push({
        id,
        bookingId: params.bookingId,
        eventId: params.eventId,
        userId: params.userId,
        ticketNumber: i,
        uniqueTicketCode,
        qrPayloadToken,
        issuedAt,
      });
    }

    return this.ticketingRepository.createMany(records, tx);
  }

  async cancelTicketsForBooking(
    bookingId: string,
    cancelledAt: Date,
    tx?: PrismaTx,
  ): Promise<number> {
    return this.ticketingRepository.cancelIssuedByBookingId(
      bookingId,
      cancelledAt,
      tx,
    );
  }

  async listBookingTickets(
    subject: AuthSubject,
    bookingId: string,
  ): Promise<TicketRecord[]> {
    const booking = await this.bookingCoordinator.getBookingSnapshot(bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }
    this.authz.assertCan(subject, 'ticket:read', {
      ownerUserId: booking.userId,
    });
    return this.ticketingRepository.findByBookingId(bookingId);
  }

  async verifyAndRedeemTicket(
    subject: AuthSubject,
    qrPayloadToken: string,
  ): Promise<{ verified: true; ticket: TicketRecord }> {
    this.authz.assertCan(subject, 'ticket:verify');

    const payload = this.qrTokenService.verify(qrPayloadToken);
    const now = this.clock.now();

    const redeemed = await this.ticketingRepository.markUsedIfIssued(
      payload.ticketId,
      payload.uniqueTicketCode,
      now,
    );

    if (redeemed) {
      return { verified: true, ticket: redeemed };
    }

    const existing = await this.ticketingRepository.findById(payload.ticketId);
    if (!existing || existing.uniqueTicketCode !== payload.uniqueTicketCode) {
      throw new NotFoundError('Ticket not found');
    }
    if (existing.ticketStatus === 'CANCELLED') {
      throw new ConflictError('Ticket has been cancelled', 'TICKET_CANCELLED');
    }
    throw new ConflictError(
      'Ticket has already been redeemed',
      'TICKET_ALREADY_USED',
    );
  }
}
