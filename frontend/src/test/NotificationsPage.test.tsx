import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NotificationsPage } from '../pages/NotificationsPage';

describe('NotificationsPage', () => {
  it('renders user email notifications with delivery status', async () => {
    const onLoad = vi.fn().mockResolvedValue([
      {
        id: 'notif-1',
        eventType: 'booking.confirmed',
        channel: 'EMAIL',
        recipient: 'holder@example.com',
        subject: 'EventHub Booking Confirmed',
        body: 'Your booking for 2 ticket(s) is confirmed.',
        status: 'SENT',
        sentAt: '2026-12-20T10:01:00.000Z',
        createdAt: '2026-12-20T10:00:59.000Z',
      },
    ]);

    const user = userEvent.setup();
    render(<NotificationsPage onLoadNotifications={onLoad} />);

    expect(await screen.findByText('EventHub Booking Confirmed')).toBeInTheDocument();
    expect(screen.getByText('SENT')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /refresh/i }));
    expect(onLoad).toHaveBeenCalledTimes(2);
  });
});
