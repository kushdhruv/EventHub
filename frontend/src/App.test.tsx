import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';

describe('App shell', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders EventHub authentication screen when signed out', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: /EventHub/i })).toBeInTheDocument();
    expect(screen.getByText(/Event Commerce & Ticket Booking Platform/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });
});
