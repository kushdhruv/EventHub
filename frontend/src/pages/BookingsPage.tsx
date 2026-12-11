import { Calendar, CreditCard, MapPin, QrCode, RotateCcw, Ticket, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CountdownBadge } from '../components/CountdownBadge';
import { QrPassCard } from '../components/QrPassCard';
import { Dialog } from '../components/ui/Dialog';
import { formatFriendlyDate, getEventCover } from '../lib/event-media';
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

const STATUS_HELPER: Record<BookingDto['status'], string> = {
  CONFIRMED: 'Ready for entry',
  RESERVED: 'Seat held · pay before timer expires',
  PENDING_PAYMENT: 'Waiting for payment confirmation',
  CANCELLED: 'Cancelled · seats released',
  EXPIRED: 'Hold timed out',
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
      setNotice('Booking cancelled and seats returned.');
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
        `Payment started (${res.payment.paymentStatus})${
          res.checkoutUrl ? ` — Checkout link: ${res.checkoutUrl}` : ''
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
        `Refund requested for ${formatMinorMoney(
          refund.amountMinor,
          refund.currencyCode,
        )} (${refund.refundStatus}).`,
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
          <h1 className="text-2xl font-bold tracking-tight text-stone-950 sm:text-3xl">
            My Bookings
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Your upcoming passes, seat holds, and booking receipts.
          </p>
        </div>
        {revalidating && !initialLoading && (
          <span className="font-mono text-xs text-stone-500">Refreshing...</span>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-emerald-200 bg-[#ECF5F2] px-4 py-3 text-sm font-medium text-[#0E5A47]"
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {initialLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-2xl border border-stone-200 bg-white"
            />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-500">
            <Ticket className="h-6 w-6" />
          </div>
          <p className="mt-3 text-base font-semibold text-stone-900">
            No bookings yet
          </p>
          <p className="mt-1 text-sm text-stone-500">
            Head to Events to grab tickets for an upcoming show.
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {bookings.map((bk) => {
            const cover = getEventCover(bk.event.category);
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
                className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4">
                    <img
                      src={cover.src}
                      alt={cover.alt}
                      className="h-20 w-24 shrink-0 rounded-xl border border-stone-200 object-cover"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-stone-950 sm:text-lg">
                          {bk.event.name}
                        </h2>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${STATUS_BADGE[bk.status]}`}
                        >
                          {bk.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-stone-500">
                        {STATUS_HELPER[bk.status]}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-stone-400" />
                          {bk.event.venue}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-stone-400" />
                          {formatFriendlyDate(bk.event.startsAt)}
                        </span>
                      </div>
                      {bk.expiresAt && canPay && (
                        <div className="mt-2.5">
                          <CountdownBadge expiresAt={bk.expiresAt} />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between border-t border-stone-100 pt-2 sm:block sm:border-t-0 sm:pt-0 sm:text-right">
                    <p className="font-mono text-lg font-bold tabular-nums text-stone-950">
                      {formatMinorMoney(bk.totalPriceMinor, bk.currencyCode)}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-stone-500">
                      {bk.tickets} ticket{bk.tickets > 1 ? 's' : ''} &middot;{' '}
                      {formatMinorMoney(bk.unitPriceMinor, bk.currencyCode)} each
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 text-xs text-stone-500">
                  <span>Booked {formatFriendlyDate(bk.bookedAt)}</span>
                  <div className="flex flex-wrap gap-2">
                    {canPay && onInitiatePayment && (
                      <button
                        type="button"
                        onClick={() => void handlePayNow(bk)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E5A47] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0A4637]"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Pay now
                      </button>
                    )}
                    {bk.status === 'CONFIRMED' && onLoadTickets && (
                      <button
                        type="button"
                        onClick={() => void handleViewTickets(bk)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-900 bg-white px-3.5 py-2 text-xs font-semibold text-stone-900 hover:bg-stone-100"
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
                          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Request refund
                        </button>
                      )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(bk)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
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
        title="Cancel this booking?"
      >
        {cancelTarget && (
          <>
            <p className="text-sm text-stone-600">
              Your{' '}
              <span className="font-semibold text-stone-950">
                {cancelTarget.tickets}
              </span>{' '}
              ticket(s) for{' '}
              <span className="font-medium text-stone-950">
                {cancelTarget.event.name}
              </span>{' '}
              will be released so others can book them.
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
          ticketsModalBooking ? ticketsModalBooking.event.name : 'Your QR Passes'
        }
        subtitle="Show these QR passes when you arrive at the venue."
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
        title="Request a Refund"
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
                Refund amount ({refundTarget.currencyCode}, leave empty for full amount)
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
