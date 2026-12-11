import { Bell, Calendar, LogOut, ShieldCheck, Ticket } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { UserDto } from '../lib/types';

interface NavbarProps {
  user: UserDto;
  onLogout: () => void;
}

export function Navbar({ user, onLogout }: NavbarProps) {
  const location = useLocation();

  const linkClass = (path: string) =>
    `inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
      location.pathname === path
        ? 'bg-stone-900 text-white'
        : 'text-stone-600 hover:bg-stone-100 hover:text-stone-950'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 text-stone-950">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0E5A47] font-mono text-xs font-bold tracking-tight text-white">
              EH
            </span>
            <span className="text-base font-bold tracking-tight">EventHub</span>
          </Link>
          <span className="rounded border border-stone-200 bg-stone-50 px-2 py-0.5 font-mono text-[11px] font-medium text-stone-700 sm:hidden">
            {user.role}
          </span>
        </div>

        <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-1.5">
          <Link to="/" className={linkClass('/')}>
            <Calendar className="h-3.5 w-3.5" />
            Events
          </Link>
          <Link to="/bookings" className={linkClass('/bookings')}>
            <Ticket className="h-3.5 w-3.5" />
            My Bookings
          </Link>
          <Link to="/notifications" className={linkClass('/notifications')}>
            <Bell className="h-3.5 w-3.5" />
            Notifications
          </Link>
          {user.role === 'ADMIN' && (
            <Link to="/admin" className={linkClass('/admin')}>
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin
            </Link>
          )}
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-2 sm:border-t-0 sm:pt-0">
          <div className="flex items-center gap-2 text-xs text-stone-600">
            <span className="font-medium text-stone-900">{user.name}</span>
            <span className="hidden rounded border border-stone-200 bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-stone-700 sm:inline">
              {user.role}
            </span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
