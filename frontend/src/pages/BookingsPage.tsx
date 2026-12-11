import { CreditCard, QrCode, RotateCcw, Ticket, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CountdownBadge } from '../components/CountdownBadge';
import { QrPassCard } from '../components/QrPassCard';
import { Dialog } from '../components/ui/Dialog';
import { formatMinorMoney, majorToMinor } from '../lib/money';
import {
  getCachedValue,
  invalidateCachePrefix,
  setCachedValue,
} from '../lib/query-cache';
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

const BOOKINGS_CACHE_KEY = 'bookings:mine';

const STATUS_BADGE: Record<BookingDto['status'], string> = {
  CONFIRMED: 'border-emerald-200 bg-[#ECF5F2] text-[#0E5A47]',
  RESERVED: 'border-amber-200 bg-amber-50 text-amber-800',
  PENDING_PAYMENT: 'border-sky-200 bg-sky-50 text-sky-800',
  CANCELLED: 'border-stone-200 bg-stone-100 text-stone-600',
  EXPIRED: 'border-red-200 bg-red-50 text-red-700',
};

export function BookingsPage({
  onLoadBookings,
  onCancelBooking,
  onLoadTickets,
  onInitiatePayment,
  onRequestRefund,
}: BookingsPageProps) {
  const [bookings, setBookings] = useState<BookingDto[]>(
    () => getCachedValue<BookingDto[]>(BOOKINGS_CACHE_KEY) ?? [],
  );
  const [initialLoading, setInitialLoading] = useState(
    () => getCachedValue<BookingDto[]>(BOOKINGS_CACHE_KEY) === undefined,
  );
  const [revalidating, setRevalidating] = useState(false);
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
    setRevalidating(true);
    setError(null);
    try {
      const items = await onLoadBookings();
      setCachedValue(BOOKINGS_CACHE_KEY, items);
      setBookings(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bookings');
    } finally {
      setInitialLoading(false);
      setRevalidating(false);
    }
  }, [onLoadBookings]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    const targetId = cancelTarget.id;
    const previous = bookings;

    // Optimistic state update
    setBookings((prev) =>
      prev.map((b) => (b.id === targetId ? { ...b, status: 'CANCELLED' } : b)),
    );
    setCancelTarget(null);
    setCancelling(true);
    setError(null);

    try {
      await onCancelBooking(targetId);
      invalidateCachePrefix('events:');
      invalidateCachePrefix('bookings:');
      setNotice('Booking cancelled and inventory released.');
      void load();
    } catch (err) {
      setBookings(previous);
      setError(err instanceof Error ? err.message : 'Cancellation failed');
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
      invalidateCachePrefix('bookings:');
      void load();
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
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-950">
            My Bookings
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Reservations, payment holds, QR admission passes, and historical pricing.
          </p>
        </div>
        {revalidating && !initialLoading && (
          <span className="font-mono text-xs text-stone-500">Refreshing...</span>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="mb-4 rounded-lg border border-emerald-200 bg-white px-4 py-3 text-sm text-stone-900"
        >
          {notice}
        </div>
      )}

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
              className="h-32 animate-pulse rounded-xl border border-stone-200 bg-white"
            />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <Ticket className="mx-auto h-8 w-8 text-stone-400" />
          <p className="mt-2 text-sm font-medium text-stone-800">
            You have not booked any events yet.
          </p>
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
                className="rounded-xl border border-stone-200 bg-white p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-stone-950">
                        {bk.event.name}
                      </h2>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${STATUS_BADGE[bk.status]}`}
                      >
                        {bk.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-stone-600">
                      {bk.event.venue} &middot;{' '}
                      <span className="font-mono text-xs">{bk.event.code}</span>
                    </p>
                    <p className="mt-1 text-xs text-stone-500">
                      Event starts: {new Date(bk.event.startsAt).toLocaleString()}
                    </p>
                    {bk.expiresAt && canPay && (
                      <div className="mt-2">
                        <CountdownBadge expiresAt={bk.expiresAt} />
                      </div>
                    )}
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="font-mono text-base font-bold tabular-nums text-stone-950">
                      {formatMinorMoney(bk.totalPriceMinor, bk.currencyCode)}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-stone-500">
                      {bk.tickets} &times;{' '}
                      {formatMinorMoney(bk.unitPriceMinor, bk.currencyCode)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 text-xs text-stone-500">
                  <span>Booked: {new Date(bk.bookedAt).toLocaleString()}</span>
                  <div className="flex flex-wrap gap-2">
                    {canPay && onInitiatePayment && (
                      <button
                        type="button"
                        onClick={() => void handlePayNow(bk)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E5A47] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0A4637]"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Pay now
                      </button>
                    )}
                    {bk.status === 'CONFIRMED' && onLoadTickets && (
                      <button
                        type="button"
                        onClick={() => void handleViewTickets(bk)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-900 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 hover:bg-stone-100"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        View tickets
                      </button>
                    )}
                    {(bk.status === 'CONFIRMED' || bk.status === 'CANCELLED') &&
                      onRequestRefund && (
                        <button
                          type="button"
                          onClick={() => setRefundTarget(bk)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Request refund
                        </button>
                      )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(bk)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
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

      <Dialog
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        titleId="cancel-dialog-title"
        title="Cancel booking?"
      >
        {cancelTarget && (
          <>
            <p className="text-sm text-stone-600">
              This will release{' '}
              <span className="font-mono font-semibold text-stone-950">
                {cancelTarget.tickets}
              </span>{' '}
              ticket(s) for{' '}
              <span className="font-medium text-stone-950">
                {cancelTarget.event.name}
              </span>{' '}
              back into available inventory.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                Keep booking
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => void handleConfirmCancel()}
                className="rounded-lg bg-[#C84B31] px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {cancelling ? 'Cancelling...' : 'Confirm cancellation'}
              </button>
            </div>
          </>
        )}
      </Dialog>

      <Dialog
        open={ticketsModalBooking !== null}
        onClose={() => setTicketsModalBooking(null)}
        titleId="tickets-dialog-title"
        title={
          ticketsModalBooking
            ? `Tickets — ${ticketsModalBooking.event.name}`
            : 'Tickets'
        }
        subtitle="Present these QR passes at the venue entrance."
        maxWidthClass="max-w-lg"
      >
        <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
          {tickets.length === 0 ? (
            <p className="text-sm text-stone-600">No tickets issued yet.</p>
          ) : (
            tickets.map((t) => <QrPassCard key={t.id} ticket={t} />)
          )}
        </div>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => setTicketsModalBooking(null)}
            className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Close
          </button>
        </div>
      </Dialog>

      <Dialog
        open={refundTarget !== null}
        onClose={() => setRefundTarget(null)}
        titleId="refund-dialog-title"
        title="Request Refund"
        subtitle={
          refundTarget
            ? `${refundTarget.event.name} · Paid ${formatMinorMoney(
                refundTarget.totalPriceMinor,
                refundTarget.currencyCode,
              )}`
            : undefined
        }
      >
        {refundTarget && (
          <form onSubmit={handleSubmitRefund} className="space-y-4">
            <div>
              <label
                htmlFor="refund-amount"
                className="block text-sm font-medium text-stone-800"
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
                className="mt-1.5 block w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="refund-reason"
                className="block text-sm font-medium text-stone-800"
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
                className="mt-1.5 block w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0E5A47] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4637]"
              >
                Submit refund
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </main>
  );
}
