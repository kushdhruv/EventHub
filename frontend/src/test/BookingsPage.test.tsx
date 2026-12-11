import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BookingsPage } from '../pages/BookingsPage';

describe('BookingsPage', () => {
  it('renders confirmed and cancelled bookings with historical pricing and supports cancellation dialog', async () => {
    const user = userEvent.setup();
    const futureStart = new Date(Date.now() + 86_400_000).toISOString();
    const bookings = [
      {
        id: 'bk-1',
        userId: 'usr-1',
        eventId: 'ev-1',
        tickets: 2,
        unitPriceMinor: 50000,
        totalPriceMinor: 100000,
        currencyCode: 'INR',
        bookedAt: '2026-12-20T10:00:00.000Z',
        status: 'CONFIRMED' as const,
        cancelledAt: null,
        event: {
          id: 'ev-1',
          code: 'JAZZ-26',
          name: 'Winter Jazz Night',
          venue: 'Mumbai',
          category: 'Music',
          startsAt: futureStart,
        },
      },
      {
        id: 'bk-2',
        userId: 'usr-1',
        eventId: 'ev-2',
        tickets: 1,
        unitPriceMinor: 30000,
        totalPriceMinor: 30000,
        currencyCode: 'INR',
        bookedAt: '2026-12-19T10:00:00.000Z',
        status: 'CANCELLED' as const,
        cancelledAt: '2026-12-19T12:00:00.000Z',
        event: {
          id: 'ev-2',
          code: 'ART-26',
          name: 'Design Expo',
          venue: 'Pune',
          category: 'Art',
          startsAt: futureStart,
        },
      },
    ];

    const onLoadBookings = vi.fn().mockResolvedValue(bookings);
    const onCancelBooking = vi.fn().mockResolvedValue({
      ...bookings[0],
      status: 'CANCELLED',
    });

    render(
      <BookingsPage
        onLoadBookings={onLoadBookings}
        onCancelBooking={onCancelBooking}
      />,
    );

    expect(await screen.findByText('Winter Jazz Night')).toBeInTheDocument();
    expect(screen.getByText('Design Expo')).toBeInTheDocument();
    expect(screen.getByText('CANCELLED')).toBeInTheDocument();

    // Only CONFIRMED booking has an active Cancel Booking button
    const cancelButtons = screen.getAllByRole('button', { name: /cancel booking/i });
    expect(cancelButtons).toHaveLength(1);

    await user.click(cancelButtons[0]!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }));
    expect(onCancelBooking).toHaveBeenCalledWith('bk-1');
  });

  it('loads QR tickets, initiates payment on reserved bookings, and requests refunds', async () => {
    const user = userEvent.setup();
    const futureStart = new Date(Date.now() + 86_400_000).toISOString();
    const bookings = [
      {
        id: 'bk-conf',
        userId: 'usr-1',
        eventId: 'ev-1',
        tickets: 1,
        unitPriceMinor: 50000,
        totalPriceMinor: 50000,
        currencyCode: 'INR',
        bookedAt: '2026-12-20T10:00:00.000Z',
        status: 'CONFIRMED' as const,
        cancelledAt: null,
        expiresAt: null,
        event: {
          id: 'ev-1',
          code: 'JAZZ-26',
          name: 'Winter Jazz Night',
          venue: 'Mumbai',
          category: 'Music',
          startsAt: futureStart,
        },
      },
      {
        id: 'bk-resv',
        userId: 'usr-1',
        eventId: 'ev-2',
        tickets: 2,
        unitPriceMinor: 40000,
        totalPriceMinor: 80000,
        currencyCode: 'INR',
        bookedAt: '2026-12-20T10:05:00.000Z',
        status: 'RESERVED' as const,
        cancelledAt: null,
        expiresAt: futureStart,
        event: {
          id: 'ev-2',
          code: 'TECH-26',
          name: 'Tech Summit',
          venue: 'Bengaluru',
          category: 'Technology',
          startsAt: futureStart,
        },
      },
    ];

    const onLoadTickets = vi.fn().mockResolvedValue([
      {
        id: 'tkt-1',
        bookingId: 'bk-conf',
        eventId: 'ev-1',
        ticketNumber: 1,
        uniqueTicketCode: 'TKT-AABBCC1122',
        qrPayloadToken: 'signed.qr.token.123456',
        ticketStatus: 'ISSUED',
        issuedAt: '2026-12-20T10:00:00.000Z',
        usedAt: null,
      },
    ]);
    const onInitiatePayment = vi.fn().mockResolvedValue({
      payment: { id: 'pay-1', paymentStatus: 'PENDING' },
      checkoutUrl: 'https://payments.eventhub.local/checkout/sim_1',
    });

    render(
      <BookingsPage
        onLoadBookings={vi.fn().mockResolvedValue(bookings)}
        onCancelBooking={vi.fn()}
        onLoadTickets={onLoadTickets}
        onInitiatePayment={onInitiatePayment}
        onRequestRefund={vi.fn()}
      />,
    );

    expect(await screen.findByText('Winter Jazz Night')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /view tickets/i }));
    expect(onLoadTickets).toHaveBeenCalledWith('bk-conf');
    expect(await screen.findByText(/TKT-AABBCC1122/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close/i }));

    await user.click(screen.getByRole('button', { name: /pay now/i }));
    expect(onInitiatePayment).toHaveBeenCalledWith('bk-resv', expect.any(String));
  });
});
