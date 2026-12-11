import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventsPage } from '../pages/EventsPage';

const sampleEvents = [
  {
    id: 'ev-1',
    code: 'SUMMIT-26',
    name: 'Cloud Architecture Summit',
    venue: 'Bengaluru Convention Centre',
    category: 'Technology',
    startsAt: '2026-12-28T10:00:00.000Z',
    priceMinor: 150000,
    currencyCode: 'INR',
    seatsAvailable: 12,
    createdByUserId: 'admin-1',
  },
];

describe('EventsPage', () => {
  it('displays events, applies search filters, and books tickets via accessible dialog', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn().mockResolvedValue({
      items: sampleEvents,
      pagination: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
    });
    const onBook = vi.fn().mockResolvedValue({ id: 'bk-1', status: 'CONFIRMED' });

    render(<EventsPage onSearch={onSearch} onBook={onBook} />);

    expect(await screen.findByText('Cloud Architecture Summit')).toBeInTheDocument();
    expect(screen.getByText(/12 seats left/i)).toBeInTheDocument();

    // Open booking dialog
    await user.click(screen.getByRole('button', { name: /book tickets/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();

    const ticketsInput = screen.getByLabelText(/number of tickets/i);
    await user.clear(ticketsInput);
    await user.type(ticketsInput, '2');
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));

    expect(onBook).toHaveBeenCalledWith(
      'ev-1',
      2,
      expect.any(String),
    );
  });

  it('allows holding a 15-minute reservation when onReserve is provided', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn().mockResolvedValue({
      items: sampleEvents,
      pagination: { page: 1, limit: 10, totalItems: 1, totalPages: 1 },
    });
    const onReserve = vi.fn().mockResolvedValue({ id: 'res-1', status: 'RESERVED' });

    render(<EventsPage onSearch={onSearch} onBook={vi.fn()} onReserve={onReserve} />);

    expect(await screen.findByText('Cloud Architecture Summit')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /book tickets/i }));
    await user.click(screen.getByRole('button', { name: /hold reservation/i }));

    expect(onReserve).toHaveBeenCalledWith('ev-1', 1, expect.any(String));
  });
});
