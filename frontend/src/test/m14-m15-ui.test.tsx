import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AdminPage } from '../pages/AdminPage';
import { AuthPage } from '../pages/AuthPage';
import { EventsPage } from '../pages/EventsPage';

describe('M14 & M15 Frontend UI', () => {
  it('supports quick external OAuth sign-in on AuthPage', async () => {
    const user = userEvent.setup();
    const onExternalLogin = vi.fn().mockResolvedValue(undefined);

    render(
      <AuthPage
        onLogin={vi.fn()}
        onRegister={vi.fn()}
        onExternalLogin={onExternalLogin}
      />,
    );

    await user.click(screen.getByRole('button', { name: /continue with google/i }));
    expect(onExternalLogin).toHaveBeenCalledWith('GOOGLE');
  });

  it('displays personalized recommendations and switches display currency on EventsPage', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn().mockResolvedValue({
      items: [
        {
          id: 'ev-1',
          code: 'JAZZ-1',
          name: 'Moonlight Jazz',
          venue: 'Mumbai',
          category: 'Music',
          startsAt: '2026-12-28T19:00:00.000Z',
          priceMinor: 850000,
          currencyCode: 'INR',
          seatsAvailable: 10,
          createdByUserId: 'admin-1',
        },
      ],
      pagination: { page: 1, limit: 9, totalItems: 1, totalPages: 1 },
    });
    const onLoadRecommendations = vi.fn().mockResolvedValue([
      {
        reason: 'Matches your interest in Music',
        event: {
          id: 'ev-2',
          code: 'REC-1',
          name: 'Indie Folk Night',
          venue: 'Delhi',
          category: 'Music',
          startsAt: '2026-12-29T19:00:00.000Z',
          priceMinor: 99900,
          currencyCode: 'INR',
          seatsAvailable: 12,
          createdByUserId: 'admin-1',
        },
      },
    ]);
    const onChangeCurrency = vi.fn().mockResolvedValue(undefined);

    render(
      <EventsPage
        preferredCurrency="INR"
        onChangeCurrency={onChangeCurrency}
        onSearch={onSearch}
        onLoadRecommendations={onLoadRecommendations}
        onBook={vi.fn()}
      />,
    );

    expect(await screen.findByText('Picked for You')).toBeInTheDocument();
    expect(screen.getByText('Indie Folk Night')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/display currency/i), 'USD');
    expect(onChangeCurrency).toHaveBeenCalledWith('USD');
  });

  it('renders conversion & category analytics summary on AdminPage', async () => {
    const onLoadAnalyticsSummary = vi.fn().mockResolvedValue({
      totals: {
        impressions: 12,
        views: 8,
        searches: 4,
        bookingsConfirmed: 2,
        bookingsCancelled: 0,
        conversionRatePercent: 25,
      },
      categoryBreakdown: [
        {
          category: 'Music',
          bookings: 2,
          ticketsSold: 4,
          revenueMinor: 400000,
        },
      ],
      topEvents: [],
    });

    render(
      <AdminPage
        onLoadEvents={vi.fn().mockResolvedValue([])}
        onCreateEvent={vi.fn()}
        onUpdateEvent={vi.fn()}
        onAddInventory={vi.fn()}
        onDeleteEvent={vi.fn()}
        onLoadAnalyticsSummary={onLoadAnalyticsSummary}
      />,
    );

    expect(await screen.findByText(/insights & conversion/i)).toBeInTheDocument();
    expect(screen.getByText(/4 tickets sold/i)).toBeInTheDocument();
    expect(screen.getByText(/25% conversion/i)).toBeInTheDocument();
  });
});
