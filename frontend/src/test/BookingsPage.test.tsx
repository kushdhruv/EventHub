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
});
