import { Link, useLocation } from 'react-router-dom';
import type { UserDto } from '../lib/types';

interface NavbarProps {
  user: UserDto;
  onLogout: () => void;
}

export function Navbar({ user, onLogout }: NavbarProps) {
  const location = useLocation();

  const linkClass = (path: string) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${
      location.pathname === path
        ? 'bg-indigo-50 text-indigo-700'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="text-xl font-bold tracking-tight text-slate-900">
            EventHub
          </Link>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 sm:hidden">
            {user.role}
          </span>
        </div>

        <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-2">
          <Link to="/" className={linkClass('/')}>
            Events
          </Link>
          <Link to="/bookings" className={linkClass('/bookings')}>
            My Bookings
          </Link>
          <Link to="/notifications" className={linkClass('/notifications')}>
            Notifications
          </Link>
          {user.role === 'ADMIN' && (
            <Link to="/admin" className={linkClass('/admin')}>
              Admin
            </Link>
          )}
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2 sm:border-t-0 sm:pt-0">
          <div className="text-xs text-slate-600">
            <span className="font-medium text-slate-900">{user.name}</span>{' '}
            <span className="hidden rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 sm:inline">
              {user.role}
            </span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
