import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AuthPage } from '../pages/AuthPage';

describe('AuthPage', () => {
  it('submits login credentials with accessible labels and displays validation errors', async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn().mockRejectedValue(new Error('Invalid email or password'));
    const onRegister = vi.fn();

    render(<AuthPage onLogin={onLogin} onRegister={onRegister} />);

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'WrongPass123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(onLogin).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'WrongPass123!',
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid email or password/i);
  });

  it('switches to registration mode and submits name, email, and password', async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    const onRegister = vi.fn().mockResolvedValue(undefined);

    render(<AuthPage onLogin={onLogin} onRegister={onRegister} />);

    await user.click(screen.getByRole('tab', { name: /create account/i }));
    await user.type(screen.getByLabelText(/full name/i), 'Priya Nair');
    await user.type(screen.getByLabelText(/email/i), 'priya@example.com');
    await user.type(screen.getByLabelText(/password/i), 'StrongPass123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(onRegister).toHaveBeenCalledWith({
      name: 'Priya Nair',
      email: 'priya@example.com',
      password: 'StrongPass123!',
    });
  });
});
