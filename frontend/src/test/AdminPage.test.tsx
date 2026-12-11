import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AdminPage } from '../pages/AdminPage';

describe('AdminPage', () => {
  it('allows admin to create an event and add inventory via dedicated controls', async () => {
    const user = userEvent.setup();
    const events = [
      {
        id: 'ev-1',
        code: 'SUMMIT-26',
        name: 'Tech Summit',
        venue: 'Bengaluru',
        category: 'Technology',
        startsAt: '2026-12-28T10:00:00.000Z',
        priceMinor: 100000,
        currencyCode: 'INR',
        seatsAvailable: 20,
        createdByUserId: 'admin-1',
      },
    ];

    const onLoadEvents = vi.fn().mockResolvedValue(events);
    const onCreateEvent = vi.fn().mockResolvedValue(events[0]);
    const onUpdateEvent = vi.fn().mockResolvedValue(events[0]);
    const onAddInventory = vi.fn().mockResolvedValue({ ...events[0], seatsAvailable: 30 });
    const onDeleteEvent = vi.fn().mockResolvedValue(undefined);

    render(
      <AdminPage
        onLoadEvents={onLoadEvents}
        onCreateEvent={onCreateEvent}
        onUpdateEvent={onUpdateEvent}
        onAddInventory={onAddInventory}
        onDeleteEvent={onDeleteEvent}
      />,
    );

    expect(await screen.findByText('Tech Summit')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/event code/i), 'NEW-2026');
    await user.type(screen.getByLabelText(/event name/i), 'New Year Gala');
    await user.type(screen.getByLabelText(/venue/i), 'Hyderabad');
    await user.type(screen.getByLabelText(/category/i), 'Music');
    await user.type(screen.getByLabelText(/start date/i), '2026-12-31T20:00');
    await user.clear(screen.getByLabelText(/price \(inr\)/i));
    await user.type(screen.getByLabelText(/price \(inr\)/i), '750');
    await user.clear(screen.getByLabelText(/initial seats/i));
    await user.type(screen.getByLabelText(/initial seats/i), '50');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    expect(onCreateEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'NEW-2026',
        name: 'New Year Gala',
        priceMinor: 75000,
        seatsAvailable: 50,
      }),
    );

    // Add inventory
    const addInput = screen.getByLabelText(/add seats for summit-26/i);
    await user.clear(addInput);
    await user.type(addInput, '10');
    await user.click(screen.getByRole('button', { name: /add seats/i }));

    expect(onAddInventory).toHaveBeenCalledWith('ev-1', 10);
  });

  it('allows admin to verify a QR ticket and trigger reconciliation or background sweep', async () => {
    const user = userEvent.setup();
    const onVerifyTicket = vi.fn().mockResolvedValue({
      verified: true,
      ticket: {
        id: 'tkt-1',
        uniqueTicketCode: 'TKT-GATE001',
        ticketStatus: 'USED',
      },
    });
    const onReconcile = vi.fn().mockResolvedValue({
      payments: { checkedCount: 1, confirmedCount: 1, failedCount: 0, latePaymentCount: 0 },
      refunds: { checkedCount: 0, succeededCount: 0, failedCount: 0 },
    });
    const onRunJobs = vi.fn().mockResolvedValue({
      skipped: false,
      expiredCount: 1,
      publishedOutboxCount: 2,
    });

    render(
      <AdminPage
        onLoadEvents={vi.fn().mockResolvedValue([])}
        onCreateEvent={vi.fn()}
        onUpdateEvent={vi.fn()}
        onAddInventory={vi.fn()}
        onDeleteEvent={vi.fn()}
        onVerifyTicket={onVerifyTicket}
        onReconcilePayments={onReconcile}
        onRunBackgroundJobs={onRunJobs}
      />,
    );

    await user.type(screen.getByLabelText(/qr ticket token/i), 'signed.qr.token.12345');
    await user.click(screen.getByRole('button', { name: /verify & redeem/i }));
    expect(onVerifyTicket).toHaveBeenCalledWith('signed.qr.token.12345');
    expect(await screen.findByText(/TKT-GATE001/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reconcile payments/i }));
    expect(onReconcile).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /run expiry & outbox sweep/i }));
    expect(onRunJobs).toHaveBeenCalled();
  });
});
