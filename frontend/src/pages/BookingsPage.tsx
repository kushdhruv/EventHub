import { useCallback, useEffect, useState } from 'react';
import { formatMinorMoney } from '../lib/money';
import type { BookingDto } from '../lib/types';

interface BookingsPageProps {
  onLoadBookings: () => Promise<BookingDto[]>;
  onCancelBooking: (bookingId: string) => Promise<BookingDto>;
}

export function BookingsPage({
  onLoadBookings,
  onCancelBooking,
}: BookingsPageProps) {
  const [bookings, setBookings] = useState<BookingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BookingDto | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await onLoadBookings();
      setBookings(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bookings');
    } finally {
      setLoading(false);
    }
  }, [onLoadBookings]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setCancelling(true);
    setError(null);
    try {
      await onCancelBooking(cancelTarget.id);
      setCancelTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed');
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your confirmed and cancelled ticket reservations with historical pricing.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-600">Loading your bookings...</p>
      ) : bookings.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          You have not booked any events yet.
        </div>
      ) : (
        <ul className="space-y-4">
          {bookings.map((bk) => {
            const canCancel =
              bk.status === 'CONFIRMED' &&
              new Date(bk.event.startsAt).getTime() > Date.now();
            return (
              <li
                key={bk.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-slate-900">
                        {bk.event.name}
                      </h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          bk.status === 'CONFIRMED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {bk.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {bk.event.venue} &middot; {bk.event.code}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Event starts: {new Date(bk.event.startsAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-base font-bold text-slate-900">
                      {formatMinorMoney(bk.totalPriceMinor, bk.currencyCode)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {bk.tickets} &times;{' '}
                      {formatMinorMoney(bk.unitPriceMinor, bk.currencyCode)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span>Booked: {new Date(bk.bookedAt).toLocaleString()}</span>
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => setCancelTarget(bk)}
                      className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      Cancel booking
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-dialog-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 id="cancel-dialog-title" className="text-lg font-bold text-slate-900">
              Cancel booking?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This will release {cancelTarget.tickets} ticket(s) for{' '}
              <span className="font-medium text-slate-900">
                {cancelTarget.event.name}
              </span>{' '}
              back into available inventory.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Keep booking
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={handleConfirmCancel}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {cancelling ? 'Cancelling...' : 'Confirm cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
