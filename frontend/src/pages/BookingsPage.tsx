import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatMinorMoney, majorToMinor } from '../lib/money';
import type {
  BookingDto,
  PaymentDto,
  RefundDto,
  TicketDto,
} from '../lib/types';

interface BookingsPageProps {
  onLoadBookings: () => Promise<BookingDto[]>;
  onCancelBooking: (bookingId: string) => Promise<BookingDto>;
  onLoadTickets?: (bookingId: string) => Promise<TicketDto[]>;
  onInitiatePayment?: (
    bookingId: string,
    idempotencyKey: string,
  ) => Promise<{ payment: PaymentDto; checkoutUrl?: string }>;
  onRequestRefund?: (
    bookingId: string,
    payload: { amountMinor?: number; reason: string },
    idempotencyKey: string,
  ) => Promise<RefundDto>;
}

const STATUS_BADGE: Record<BookingDto['status'], string> = {
  CONFIRMED: 'bg-emerald-50 text-emerald-700',
  RESERVED: 'bg-amber-50 text-amber-700',
  PENDING_PAYMENT: 'bg-sky-50 text-sky-700',
  CANCELLED: 'bg-slate-100 text-slate-600',
  EXPIRED: 'bg-rose-50 text-rose-700',
};

export function BookingsPage({
  onLoadBookings,
  onCancelBooking,
  onLoadTickets,
  onInitiatePayment,
  onRequestRefund,
}: BookingsPageProps) {
  const [bookings, setBookings] = useState<BookingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<BookingDto | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [ticketsModalBooking, setTicketsModalBooking] =
    useState<BookingDto | null>(null);
  const [tickets, setTickets] = useState<TicketDto[]>([]);

  const [refundTarget, setRefundTarget] = useState<BookingDto | null>(null);
  const [refundAmountMajor, setRefundAmountMajor] = useState('');
  const [refundReason, setRefundReason] = useState('Customer requested refund');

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
      setNotice('Booking cancelled and inventory released.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed');
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  }

  async function handleViewTickets(bk: BookingDto) {
    if (!onLoadTickets) return;
    setError(null);
    try {
      const list = await onLoadTickets(bk.id);
      setTickets(list);
      setTicketsModalBooking(bk);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load tickets');
    }
  }

  async function handlePayNow(bk: BookingDto) {
    if (!onInitiatePayment) return;
    setError(null);
    setNotice(null);
    try {
      const res = await onInitiatePayment(bk.id, crypto.randomUUID());
      setNotice(
        `Payment initiated (${res.payment.paymentStatus})${
          res.checkoutUrl ? ` — Checkout: ${res.checkoutUrl}` : ''
        }`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment initiation failed');
    }
  }

  async function handleSubmitRefund(e: FormEvent) {
    e.preventDefault();
    if (!refundTarget || !onRequestRefund) return;
    setError(null);
    try {
      const parsedAmount =
        refundAmountMajor.trim() !== ''
          ? majorToMinor(Number(refundAmountMajor), refundTarget.currencyCode)
          : undefined;
      const refund = await onRequestRefund(
        refundTarget.id,
        {
          ...(parsedAmount !== undefined ? { amountMinor: parsedAmount } : {}),
          reason: refundReason,
        },
        crypto.randomUUID(),
      );
      setNotice(
        `Refund requested: ${formatMinorMoney(
          refund.amountMinor,
          refund.currencyCode,
        )} (${refund.refundStatus})`,
      );
      setRefundTarget(null);
      setRefundAmountMajor('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refund request failed');
      setRefundTarget(null);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your reservations, payments, issued QR tickets, and historical pricing.
        </p>
      </div>

      {notice && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {notice}
        </div>
      )}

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
              (bk.status === 'CONFIRMED' ||
                bk.status === 'RESERVED' ||
                bk.status === 'PENDING_PAYMENT') &&
              new Date(bk.event.startsAt).getTime() > Date.now();
            const canPay =
              (bk.status === 'RESERVED' || bk.status === 'PENDING_PAYMENT') &&
              (!bk.expiresAt || new Date(bk.expiresAt).getTime() > Date.now());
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
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[bk.status]}`}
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
                    {bk.expiresAt && canPay && (
                      <p className="mt-1 text-xs font-medium text-amber-700">
                        Reservation expires:{' '}
                        {new Date(bk.expiresAt).toLocaleString()}
                      </p>
                    )}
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
                  <div className="flex flex-wrap gap-2">
                    {canPay && onInitiatePayment && (
                      <button
                        type="button"
                        onClick={() => void handlePayNow(bk)}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        Pay now
                      </button>
                    )}
                    {bk.status === 'CONFIRMED' && onLoadTickets && (
                      <button
                        type="button"
                        onClick={() => void handleViewTickets(bk)}
                        className="rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        View tickets
                      </button>
                    )}
                    {(bk.status === 'CONFIRMED' || bk.status === 'CANCELLED') &&
                      onRequestRefund && (
                        <button
                          type="button"
                          onClick={() => setRefundTarget(bk)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Request refund
                        </button>
                      )}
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

      {ticketsModalBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tickets-dialog-title"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 id="tickets-dialog-title" className="text-lg font-bold text-slate-900">
              Tickets — {ticketsModalBooking.event.name}
            </h2>
            <div className="mt-4 max-h-80 space-y-3 overflow-y-auto">
              {tickets.length === 0 ? (
                <p className="text-sm text-slate-600">No tickets issued yet.</p>
              ) : (
                tickets.map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-slate-900">
                        #{t.ticketNumber} &middot; {t.uniqueTicketCode}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">
                        {t.ticketStatus}
                      </span>
                    </div>
                    <p className="mt-2 break-all font-mono text-[11px] text-slate-600">
                      QR Token: {t.qrPayloadToken}
                    </p>
                  </div>
                ))
              )}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setTicketsModalBooking(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="refund-dialog-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 id="refund-dialog-title" className="text-lg font-bold text-slate-900">
              Request Refund
            </h2>
            <form onSubmit={handleSubmitRefund} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="refund-amount"
                  className="block text-sm font-medium text-slate-700"
                >
                  Amount ({refundTarget.currencyCode}, leave blank for full remaining)
                </label>
                <input
                  id="refund-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={refundAmountMajor}
                  onChange={(e) => setRefundAmountMajor(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="refund-reason"
                  className="block text-sm font-medium text-slate-700"
                >
                  Reason
                </label>
                <input
                  id="refund-reason"
                  type="text"
                  required
                  minLength={2}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  Submit refund
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
