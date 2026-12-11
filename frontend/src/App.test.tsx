import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App foundation shell', () => {
  it('renders EventHub application header and status view', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: /EventHub/i })).toBeInTheDocument();
    expect(screen.getByText(/Event Commerce & Ticket Booking Platform/i)).toBeInTheDocument();
  });
});
