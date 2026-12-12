import {
  Armchair,
  CalendarPlus,
  CalendarRange,
  QrCode,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Dialog } from '../components/ui/Dialog';
import { formatFriendlyDate, getEventCover } from '../lib/event-media';
import { formatMinorMoney, majorToMinor } from '../lib/money';
import { invalidateCachePrefix } from '../lib/query-cache';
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
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [category, setCategory] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [priceMajor, setPriceMajor] = useState('500');
  const [seatsAvailable, setSeatsAvailable] = useState('50');
  const [seatAdditions, setSeatAdditions] = useState<Record<string, string>>({});

  const [editing, setEditing] = useState<EventDto | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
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

  const totalOpenSeats = events.reduce((sum, ev) => sum + ev.seatsAvailable, 0);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await onCreateEvent({
        code,
        name,
        ...(description.trim() ? { description: description.trim() } : {}),
        venue,
        category,
        startsAt: new Date(startsAt).toISOString(),
        priceMinor: majorToMinor(Number(priceMajor), 'INR'),
        currencyCode: 'INR',
        seatsAvailable: Number(seatsAvailable),
      });
      setCode('');
      setName('');
      setDescription('');
      setVenue('');
      setCategory('');
      setStartsAt('');
      invalidateCachePrefix('events:');
      setNotice('New event is live.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create event');
    }
  }

  async function handleAddSeats(eventId: string) {
    setError(null);
    setNotice(null);
    const amount = Number(seatAdditions[eventId] ?? '10');
    const previous = events;
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === eventId
          ? { ...ev, seatsAvailable: ev.seatsAvailable + amount }
          : ev,
      ),
    );
    try {
      await onAddInventory(eventId, amount);
      invalidateCachePrefix('events:');
      setNotice(`Added ${amount} seat(s).`);
      void load();
    } catch (err) {
      setEvents(previous);
      setError(err instanceof Error ? err.message : 'Failed to add seats');
    }
  }

  async function handleDelete(eventId: string) {
    setError(null);
    setNotice(null);
    try {
      await onDeleteEvent(eventId);
      invalidateCachePrefix('events:');
      setEvents((prev) => prev.filter((ev) => ev.id !== eventId));
      setNotice('Event removed.');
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
        description: editDescription.trim() || null,
        venue: editVenue,
        priceMinor: majorToMinor(Number(editPriceMajor), editing.currencyCode),
      });
      invalidateCachePrefix('events:');
      setEditing(null);
      setNotice('Event details updated.');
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
        `Checked ${res.payments.checkedCount} payment(s) (${res.payments.confirmedCount} confirmed) and ${res.refunds.checkedCount} refund(s).`,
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
        `Check complete: ${res.expiredCount ?? 0} expired hold(s) cleared, ${res.publishedOutboxCount ?? 0} notification(s) sent.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Background check failed');
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-stone-950 sm:text-3xl">
          Admin Dashboard
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Add events, adjust seats, scan guest passes at the door, and run quick checks.
        </p>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3.5 rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECF5F2] text-[#0E5A47]">
            <CalendarRange className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Live Events</p>
            <p className="font-mono text-xl font-bold tabular-nums text-stone-950">
              {events.length}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3.5 rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECF5F2] text-[#0E5A47]">
            <Armchair className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Open Seats</p>
            <p className="font-mono text-xl font-bold tabular-nums text-stone-950">
              {totalOpenSeats}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3.5 rounded-2xl border border-stone-200 bg-white p-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-100 text-stone-700">
            <QrCode className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-stone-500">Gate Check-in</p>
            <p className="text-sm font-semibold text-stone-950">Scanner ready below</p>
          </div>
        </div>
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

      <section
        aria-labelledby="create-event-heading"
        className="mb-8 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6"
      >
        <div className="flex items-center gap-2">
          <CalendarPlus className="h-5 w-5 text-[#0E5A47]" />
          <h2 id="create-event-heading" className="text-base font-bold text-stone-950">
            Add a New Event
          </h2>
        </div>
        <p className="mt-1 text-xs text-stone-500">
          Fill out the details below to publish tickets immediately.
        </p>

        <form onSubmit={handleCreate} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="ev-code" className="block text-xs font-medium text-stone-700">
              Event code
            </label>
            <input
              id="ev-code"
              type="text"
              required
              placeholder="SUMMER-26"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-name" className="block text-xs font-medium text-stone-700">
              Event name
            </label>
            <input
              id="ev-name"
              type="text"
              required
              placeholder="Acoustic Night"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-venue" className="block text-xs font-medium text-stone-700">
              Venue
            </label>
            <input
              id="ev-venue"
              type="text"
              required
              placeholder="Mumbai Opera House"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-category" className="block text-xs font-medium text-stone-700">
              Category
            </label>
            <input
              id="ev-category"
              type="text"
              required
              placeholder="Music, Technology, Workshop"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-starts" className="block text-xs font-medium text-stone-700">
              Start date &amp; time
            </label>
            <input
              id="ev-starts"
              type="datetime-local"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-price" className="block text-xs font-medium text-stone-700">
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
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-sm"
            />
          </div>
          <div>
            <label htmlFor="ev-seats" className="block text-xs font-medium text-stone-700">
              Initial seats
            </label>
            <input
              id="ev-seats"
              type="number"
              min="0"
              required
              value={seatsAvailable}
              onChange={(e) => setSeatsAvailable(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-1.5 font-mono text-sm"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label htmlFor="ev-description" className="block text-xs font-medium text-stone-700">
              Short description (optional)
            </label>
            <input
              id="ev-description"
              type="text"
              maxLength={1000}
              placeholder="What makes this event special—lineup, format, or highlights"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0E5A47] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4637]"
            >
              Create event
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="manage-events-heading" className="space-y-3">
        <h2 id="manage-events-heading" className="text-base font-bold text-stone-950">
          Your Events
        </h2>
        {loading ? (
          <p className="text-sm text-stone-600">Loading events...</p>
        ) : (
          events.map((ev) => {
            const cover = getEventCover(ev.category);
            return (
              <article
                key={ev.id}
                className="flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex items-center gap-3.5">
                  <img
                    src={cover.src}
                    alt={cover.alt}
                    className="h-14 w-20 shrink-0 rounded-xl border border-stone-200 object-cover"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-stone-950">{ev.name}</h3>
                      <span className="rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                        {ev.category}
                      </span>
                    </div>
                    {ev.description && (
                      <p className="mt-1 line-clamp-1 max-w-xl text-xs text-stone-500">
                        {ev.description}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-stone-600 sm:text-sm">
                      {ev.venue} &middot; {formatFriendlyDate(ev.startsAt)} &middot;{' '}
                      <span className="font-mono font-semibold text-stone-900">
                        {formatMinorMoney(ev.priceMinor, ev.currencyCode)}
                      </span>{' '}
                      &middot;{' '}
                      <span className="font-mono font-semibold text-[#0E5A47]">
                        {ev.seatsAvailable} seats open
                      </span>
                    </p>
                  </div>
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
                    className="w-20 rounded-lg border border-stone-300 px-2.5 py-1.5 font-mono text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddSeats(ev.id)}
                    className="rounded-lg border border-stone-900 bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 hover:bg-stone-100"
                  >
                    Add seats
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(ev);
                      setEditName(ev.name);
                      setEditDescription(ev.description ?? '');
                      setEditVenue(ev.venue);
                      setEditPriceMajor(String(ev.priceMinor / 100));
                    }}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(ev.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>

      {(onVerifyTicket || onReconcilePayments || onRunBackgroundJobs) && (
        <section
          aria-labelledby="ops-heading"
          className="mt-8 grid gap-6 lg:grid-cols-2"
        >
          {onVerifyTicket && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2
                id="ops-heading"
                className="flex items-center gap-2 text-base font-bold text-stone-950"
              >
                <QrCode className="h-4 w-4 text-[#0E5A47]" />
                Door Ticket Scanner
              </h2>
              <p className="mt-1 text-xs text-stone-500">
                Paste a guest pass token to check them in at the entrance.
              </p>
              <form onSubmit={handleVerifyQr} className="mt-3 space-y-3">
                <div>
                  <label
                    htmlFor="qr-token-input"
                    className="block text-xs font-medium text-stone-700"
                  >
                    QR ticket token
                  </label>
                  <input
                    id="qr-token-input"
                    type="text"
                    required
                    placeholder="Paste pass token here"
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    className="mt-1 block w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0E5A47] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4637]"
                >
                  Verify &amp; redeem
                </button>
              </form>
              {verifiedTicket && (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-[#ECF5F2] p-3 text-xs text-stone-900">
                  Checked in:{' '}
                  <span className="font-mono font-bold">
                    {verifiedTicket.uniqueTicketCode}
                  </span>{' '}
                  ({verifiedTicket.ticketStatus}).
                </div>
              )}
            </div>
          )}

          {(onReconcilePayments || onRunBackgroundJobs) && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-stone-950">
                <RefreshCw className="h-4 w-4 text-[#0E5A47]" />
                Quick System Checks
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                Clear expired seat holds or sync pending payments anytime.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {onReconcilePayments && (
                  <button
                    type="button"
                    onClick={() => void handleReconcile()}
                    className="rounded-lg border border-stone-900 bg-white px-4 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-100"
                  >
                    Reconcile payments
                  </button>
                )}
                {onRunBackgroundJobs && (
                  <button
                    type="button"
                    onClick={() => void handleRunJobs()}
                    className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Run expiry &amp; outbox sweep
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        titleId="edit-event-title"
        title={editing ? `Edit ${editing.name}` : 'Edit event'}
      >
        {editing && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label htmlFor="edit-name" className="block text-sm font-medium text-stone-800">
                Name
              </label>
              <input
                id="edit-name"
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-description" className="block text-sm font-medium text-stone-800">
                Description
              </label>
              <textarea
                id="edit-description"
                rows={2}
                maxLength={1000}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-venue" className="block text-sm font-medium text-stone-800">
                Venue
              </label>
              <input
                id="edit-venue"
                type="text"
                required
                value={editVenue}
                onChange={(e) => setEditVenue(e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-price" className="block text-sm font-medium text-stone-800">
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
                className="mt-1.5 block w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0E5A47] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4637]"
              >
                Save changes
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </main>
  );
}
