import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BookingsPage } from '../pages/BookingsPage';
import { EventsPage } from '../pages/EventsPage';

describe('M12 UI: Tiers, Assigned Seat Selection, Waitlist & Friendly Refs', () => {
  it('supports tier selection, seat picker, and joining waitlist on sold-out events', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn().mockResolvedValue({
      items: [
        {
          id: 'ev-seats',
          code: 'CHAMBER-26',
          name: 'Candlelight Chamber Strings',
          venue: 'Museum Theatre, Chennai',
          category: 'Music',
          startsAt: '2026-12-29T19:00:00.000Z',
          priceMinor: 150000,
          currencyCode: 'INR',
          seatsAvailable: 4,
          createdByUserId: 'admin-1',
        },
        {
          id: 'ev-full',
          code: 'STORIES-26',
          name: 'Small Stories Live',
          venue: 'Ranga Shankara, Bengaluru',
          category: 'Art & Culture',
          startsAt: '2026-12-30T19:00:00.000Z',
          priceMinor: 69900,
          currencyCode: 'INR',
          seatsAvailable: 0,
          createdByUserId: 'admin-1',
        },
      ],
      pagination: { page: 1, limit: 9, totalItems: 2, totalPages: 1 },
    });

    const onLoadOptions = vi.fn().mockResolvedValue({
      categories: [
        {
          id: 'cat-vip',
          eventId: 'ev-seats',
          name: 'VIP Lounge',
          priceMinor: 250000,
          currencyCode: 'INR',
          capacity: 5,
          seatsAvailable: 4,
        },
      ],
      seats: [
        {
          id: 'seat-a1',
          eventId: 'ev-seats',
          section: 'Main Hall',
          rowLabel: 'A',
          seatNumber: 1,
          seatCode: 'A1',
          status: 'AVAILABLE',
        },
        {
          id: 'seat-a2',
          eventId: 'ev-seats',
          section: 'Main Hall',
          rowLabel: 'A',
          seatNumber: 2,
          seatCode: 'A2',
          status: 'BOOKED',
        },
      ],
    });

    const onBook = vi.fn().mockResolvedValue({
      id: '11111111-2222-3333-4444-555555555555',
      referenceCode: 'EH-VIP123',
      status: 'CONFIRMED',
    });
    const onJoinWaitlist = vi.fn().mockResolvedValue({ position: 1 });

    render(
      <EventsPage
        onSearch={onSearch}
        onLoadOptions={onLoadOptions}
        onBook={onBook}
        onJoinWaitlist={onJoinWaitlist}
      />,
    );

    expect(await screen.findByText('Candlelight Chamber Strings')).toBeInTheDocument();

    // Open booking modal for seated event
    await user.click(screen.getByRole('button', { name: /book tickets/i }));
    expect(await screen.findByText('VIP Lounge')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'A2' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'A1' }));
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));

    expect(onBook).toHaveBeenCalledWith(
      'ev-seats',
      1,
      expect.any(String),
      { categoryId: 'cat-vip', seatIds: ['seat-a1'] },
    );
    expect(await screen.findByRole('status')).toHaveTextContent('#EH-VIP123');

    // Join waitlist on sold-out event
    await user.click(screen.getByRole('button', { name: /join waitlist/i }));
    const waitlistButtons = screen.getAllByRole('button', { name: /join waitlist/i });
    await user.click(waitlistButtons[waitlistButtons.length - 1]!);
    expect(onJoinWaitlist).toHaveBeenCalledWith('ev-full', 1);
  });

  it('displays friendly short booking refs, seat chips, and waitlist queue on BookingsPage', async () => {
    const rawUuid = '9a37fd26-cdee-45d6-b261-36c540ba6acf';
    const onLoadBookings = vi.fn().mockResolvedValue([
      {
        id: rawUuid,
        referenceCode: 'EH-8K4M2P',
        userId: 'usr-1',
        eventId: 'ev-1',
        categoryName: 'VIP Lounge',
        seatLabels: ['A1', 'A2'],
        tickets: 2,
        unitPriceMinor: 250000,
        totalPriceMinor: 500000,
        currencyCode: 'INR',
        bookedAt: '2026-12-20T10:00:00.000Z',
        status: 'CONFIRMED',
        cancelledAt: null,
        event: {
          id: 'ev-1',
          code: 'CHAMBER-26',
          name: 'Candlelight Chamber Strings',
          venue: 'Museum Theatre, Chennai',
          category: 'Music',
          startsAt: '2027-01-15T19:00:00.000Z',
        },
      },
    ]);

    const onLoadWaitlist = vi.fn().mockResolvedValue([
      {
        id: 'wl-1',
        eventId: 'ev-2',
        requestedTickets: 2,
        status: 'WAITING',
        createdAt: '2026-12-20T10:00:00.000Z',
        position: 1,
        event: {
          id: 'ev-2',
          code: 'STORIES-26',
          name: 'Small Stories Live',
          venue: 'Ranga Shankara, Bengaluru',
          startsAt: '2027-01-20T19:00:00.000Z',
        },
      },
    ]);

    render(
      <BookingsPage
        onLoadBookings={onLoadBookings}
        onCancelBooking={vi.fn()}
        onLoadWaitlist={onLoadWaitlist}
        onLeaveWaitlist={vi.fn()}
      />,
    );

    expect(await screen.findByText(/#EH-8K4M2P/)).toBeInTheDocument();
    expect(screen.getByText('A1')).toBeInTheDocument();
    expect(screen.getByText('A2')).toBeInTheDocument();
    expect(screen.getByText('QUEUE #1')).toBeInTheDocument();
    expect(screen.queryByText(rawUuid)).not.toBeInTheDocument();
  });
});
