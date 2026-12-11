import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatMinorMoney, majorToMinor } from '../lib/money';
import type {
  CreateEventPayload,
  EventDto,
  TicketDto,
  UpdateEventPayload,
} from '../lib/types';

interface AdminPageProps {
  onLoadEvents: () => Promise<EventDto[]>;
  onCreateEvent: (payload: CreateEventPayload) => Promise<EventDto>;
  onUpdateEvent: (id: string, payload: UpdateEventPayload) => Promise<EventDto>;
  onAddInventory: (id: string, additionalSeats: number) => Promise<EventDto>;
  onDeleteEvent: (id: string) => Promise<void>;
  onVerifyTicket?: (
    qrPayloadToken: string,
  ) => Promise<{ verified: boolean; ticket: TicketDto }>;
  onReconcilePayments?: () => Promise<{
    payments: {
      checkedCount: number;
      confirmedCount: number;
      failedCount: number;
      latePaymentCount: number;
    };
    refunds: {
      checkedCount: number;
      succeededCount: number;
      failedCount: number;
    };
  }>;
  onRunBackgroundJobs?: () => Promise<{
    skipped: boolean;
    expiredCount?: number;
    publishedOutboxCount?: number;
  }>;
}

export function AdminPage({
  onLoadEvents,
  onCreateEvent,
  onUpdateEvent,
  onAddInventory,
  onDeleteEvent,
  onVerifyTicket,
  onReconcilePayments,
  onRunBackgroundJobs,
}: AdminPageProps) {
  const [events, setEvents] = useState<EventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [category, setCategory] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [priceMajor, setPriceMajor] = useState('500');
  const [seatsAvailable, setSeatsAvailable] = useState('50');
  const [seatAdditions, setSeatAdditions] = useState<Record<string, string>>({});

  const [editing, setEditing] = useState<EventDto | null>(null);
  const [editName, setEditName] = useState('');
  const [editVenue, setEditVenue] = useState('');
  const [editPriceMajor, setEditPriceMajor] = useState('');

  const [qrInput, setQrInput] = useState('');
  const [verifiedTicket, setVerifiedTicket] = useState<TicketDto | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setEvents(await onLoadEvents());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin events');
    } finally {
      setLoading(false);
    }
  }, [onLoadEvents]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await onCreateEvent({
        code,
        name,
        venue,
        category,
        startsAt: new Date(startsAt).toISOString(),
        priceMinor: majorToMinor(Number(priceMajor), 'INR'),
        currencyCode: 'INR',
        seatsAvailable: Number(seatsAvailable),
      });
      setCode('');
      setName('');
      setVenue('');
      setCategory('');
      setStartsAt('');
      setNotice('Event created successfully.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create event');
    }
  }

  async function handleAddSeats(eventId: string) {
    setError(null);
    setNotice(null);
    const amount = Number(seatAdditions[eventId] ?? '10');
    try {
      await onAddInventory(eventId, amount);
      setNotice(`Added ${amount} seat(s).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add seats');
    }
  }

  async function handleDelete(eventId: string) {
    setError(null);
    setNotice(null);
    try {
      await onDeleteEvent(eventId);
      setNotice('Event deleted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete event');
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    try {
      await onUpdateEvent(editing.id, {
        name: editName,
        venue: editVenue,
        priceMinor: majorToMinor(Number(editPriceMajor), editing.currencyCode),
      });
      setEditing(null);
      setNotice('Event metadata updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update event');
    }
  }

  async function handleVerifyQr(e: FormEvent) {
    e.preventDefault();
    if (!onVerifyTicket) return;
    setError(null);
    setVerifiedTicket(null);
    try {
      const res = await onVerifyTicket(qrInput.trim());
      setVerifiedTicket(res.ticket);
      setQrInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ticket verification failed');
    }
  }

  async function handleReconcile() {
    if (!onReconcilePayments) return;
    setError(null);
    setNotice(null);
    try {
      const res = await onReconcilePayments();
      setNotice(
        `Reconciled ${res.payments.checkedCount} payment(s) (${res.payments.confirmedCount} confirmed) and ${res.refunds.checkedCount} refund(s) (${res.refunds.succeededCount} succeeded).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconciliation failed');
    }
  }

  async function handleRunJobs() {
    if (!onRunBackgroundJobs) return;
    setError(null);
    setNotice(null);
    try {
      const res = await onRunBackgroundJobs();
      setNotice(
        `Sweep completed: ${res.expiredCount ?? 0} reservation(s) expired, ${res.publishedOutboxCount ?? 0} outbox event(s) published.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Background sweep failed');
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Admin Event Dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create events, update metadata, and manage ticket inventory.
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

      <section
        aria-labelledby="create-event-heading"
        className="mb-8 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 id="create-event-heading" className="text-lg font-semibold text-slate-900">
          Create New Event
        </h2>
        <form onSubmit={handleCreate} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="ev-code" className="block text-xs font-medium text-slate-700">
              Event code
            </label>
            <input
              id="ev-code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-name" className="block text-xs font-medium text-slate-700">
              Event name
            </label>
            <input
              id="ev-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-venue" className="block text-xs font-medium text-slate-700">
              Venue
            </label>
            <input
              id="ev-venue"
              type="text"
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-category" className="block text-xs font-medium text-slate-700">
              Category
            </label>
            <input
              id="ev-category"
              type="text"
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-starts" className="block text-xs font-medium text-slate-700">
              Start date &amp; time
            </label>
            <input
              id="ev-starts"
              type="datetime-local"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-price" className="block text-xs font-medium text-slate-700">
              Price (INR)
            </label>
            <input
              id="ev-price"
              type="number"
              min="0"
              step="0.01"
              required
              value={priceMajor}
              onChange={(e) => setPriceMajor(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-seats" className="block text-xs font-medium text-slate-700">
              Initial seats
            </label>
            <input
              id="ev-seats"
              type="number"
              min="0"
              required
              value={seatsAvailable}
              onChange={(e) => setSeatsAvailable(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Create event
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="manage-events-heading" className="space-y-4">
        <h2 id="manage-events-heading" className="text-lg font-semibold text-slate-900">
          Managed Events
        </h2>
        {loading ? (
          <p className="text-sm text-slate-600">Loading events...</p>
        ) : (
          events.map((ev) => (
            <article
              key={ev.id}
              className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-slate-900">{ev.name}</h3>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                    {ev.code}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {ev.venue} &middot; {formatMinorMoney(ev.priceMinor, ev.currencyCode)} &middot;{' '}
                  <span className="font-medium text-slate-900">
                    {ev.seatsAvailable} seats available
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={`add-seats-${ev.id}`} className="sr-only">
                  Add seats for {ev.code}
                </label>
                <input
                  id={`add-seats-${ev.id}`}
                  type="number"
                  min={1}
                  value={seatAdditions[ev.id] ?? '10'}
                  onChange={(e) =>
                    setSeatAdditions((prev) => ({
                      ...prev,
                      [ev.id]: e.target.value,
                    }))
                  }
                  className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => handleAddSeats(ev.id)}
                  className="rounded-lg border border-indigo-300 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  Add seats
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(ev);
                    setEditName(ev.name);
                    setEditVenue(ev.venue);
                    setEditPriceMajor(String(ev.priceMinor / 100));
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(ev.id)}
                  className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      {(onVerifyTicket || onReconcilePayments || onRunBackgroundJobs) && (
        <section
          aria-labelledby="ops-heading"
          className="mt-8 grid gap-6 lg:grid-cols-2"
        >
          {onVerifyTicket && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 id="ops-heading" className="text-lg font-semibold text-slate-900">
                QR Ticket Gate Scanner
              </h2>
              <form onSubmit={handleVerifyQr} className="mt-3 space-y-3">
                <div>
                  <label
                    htmlFor="qr-token-input"
                    className="block text-xs font-medium text-slate-700"
                  >
                    QR ticket token
                  </label>
                  <input
                    id="qr-token-input"
                    type="text"
                    required
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Verify &amp; redeem
                </button>
              </form>
              {verifiedTicket && (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  Ticket <span className="font-mono font-bold">{verifiedTicket.uniqueTicketCode}</span>{' '}
                  redeemed ({verifiedTicket.ticketStatus}).
                </div>
              )}
            </div>
          )}

          {(onReconcilePayments || onRunBackgroundJobs) && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">
                Platform Operations
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Manually trigger provider reconciliation or reservation/outbox sweeps.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {onReconcilePayments && (
                  <button
                    type="button"
                    onClick={() => void handleReconcile()}
                    className="rounded-lg border border-indigo-300 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    Reconcile payments
                  </button>
                )}
                {onRunBackgroundJobs && (
                  <button
                    type="button"
                    onClick={() => void handleRunJobs()}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Run expiry &amp; outbox sweep
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-event-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 id="edit-event-title" className="text-lg font-bold text-slate-900">
              Edit {editing.code}
            </h2>
            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="edit-name" className="block text-sm font-medium text-slate-700">
                  Name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-venue" className="block text-sm font-medium text-slate-700">
                  Venue
                </label>
                <input
                  id="edit-venue"
                  type="text"
                  required
                  value={editVenue}
                  onChange={(e) => setEditVenue(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-price" className="block text-sm font-medium text-slate-700">
                  Price ({editing.currencyCode})
                </label>
                <input
                  id="edit-price"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={editPriceMajor}
                  onChange={(e) => setEditPriceMajor(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  Save changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
