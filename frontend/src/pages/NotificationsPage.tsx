import { Bell, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { getCachedValue, setCachedValue } from '../lib/query-cache';
import type { NotificationDto } from '../lib/types';

interface NotificationsPageProps {
  onLoadNotifications: () => Promise<NotificationDto[]>;
}

const NOTIFICATIONS_CACHE_KEY = 'notifications:mine';

export function NotificationsPage({
  onLoadNotifications,
}: NotificationsPageProps) {
  const [items, setItems] = useState<NotificationDto[]>(
    () => getCachedValue<NotificationDto[]>(NOTIFICATIONS_CACHE_KEY) ?? [],
  );
  const [initialLoading, setInitialLoading] = useState(
    () => getCachedValue<NotificationDto[]>(NOTIFICATIONS_CACHE_KEY) === undefined,
  );
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const next = await onLoadNotifications();
      setCachedValue(NOTIFICATIONS_CACHE_KEY, next);
      setItems(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load notifications',
      );
    } finally {
      setInitialLoading(false);
    }
  }, [onLoadNotifications]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-950">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Booking confirmations, cancellations, and outbox delivery status.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {initialLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-stone-200 bg-white"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-stone-400" />
          <p className="mt-2 text-sm font-medium text-stone-800">
            No notifications dispatched yet.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((n) => (
            <li
              key={n.id}
              className="rounded-xl border border-stone-200 bg-white p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-950">
                  {n.subject}
                </h2>
                <span
                  className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    n.status === 'SENT'
                      ? 'border-emerald-200 bg-[#ECF5F2] text-[#0E5A47]'
                      : n.status === 'FAILED'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {n.status}
                </span>
              </div>
              <p className="mt-1 text-sm text-stone-600">{n.body}</p>
              <p className="mt-2 font-mono text-[11px] text-stone-500">
                {n.channel} &middot; {n.recipient} &middot;{' '}
                {new Date(n.sentAt ?? n.createdAt).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
