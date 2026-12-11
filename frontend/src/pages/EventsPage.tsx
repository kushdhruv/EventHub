import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatMinorMoney, majorToMinor } from '../lib/money';
import type {
  BookingDto,
  EventDto,
  PaginatedEventsDto,
  SearchEventsParams,
} from '../lib/types';

interface EventsPageProps {
  onSearch: (params: SearchEventsParams) => Promise<PaginatedEventsDto>;
  onBook: (
    eventId: string,
    tickets: number,
    idempotencyKey: string,
  ) => Promise<Pick<BookingDto, 'id' | 'status'>>;
  onReserve?: (
    eventId: string,
    tickets: number,
    idempotencyKey: string,
  ) => Promise<Pick<BookingDto, 'id' | 'status'>>;
}

export function EventsPage({ onSearch, onBook, onReserve }: EventsPageProps) {
  const [events, setEvents] = useState<EventDto[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [venue, setVenue] = useState('');
  const [maxPriceMajor, setMaxPriceMajor] = useState('');
  const [sortBy, setSortBy] = useState<'startsAt' | 'priceMinor' | 'name'>('startsAt');

  const [selectedEvent, setSelectedEvent] = useState<EventDto | null>(null);
  const [ticketInput, setTicketInput] = useState('1');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);

  const ticketCount = Math.max(1, Number.parseInt(ticketInput, 10) || 1);

  const loadEvents = useCallback(
    async (targetPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const parsedMax =
          maxPriceMajor.trim() !== '' && !Number.isNaN(Number(maxPriceMajor))
            ? majorToMinor(Number(maxPriceMajor), 'INR')
            : undefined;
        const result = await onSearch({
          ...(q.trim() ? { q: q.trim() } : {}),
          ...(category.trim() ? { category: category.trim() } : {}),
          ...(venue.trim() ? { venue: venue.trim() } : {}),
          ...(parsedMax !== undefined ? { maxPriceMinor: parsedMax } : {}),
          sortBy,
          sortOrder: 'asc',
          page: targetPage,
          limit: 9,
        });
        setEvents(result.items);
        setTotalPages(result.pagination.totalPages);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load events');
      } finally {
        setLoading(false);
      }
    },
    [onSearch, q, category, venue, maxPriceMajor, sortBy],
  );

  useEffect(() => {
    void loadEvents(page);
  }, [loadEvents, page]);

  function openBookingDialog(event: EventDto) {
    setSelectedEvent(event);
    setTicketInput('1');
    setIdempotencyKey(crypto.randomUUID());
    setBookingError(null);
  }

  async function submitBooking(mode: 'INSTANT' | 'RESERVE') {
    if (!selectedEvent) return;
    const requestedTickets = Number.parseInt(ticketInput, 10);
    if (!Number.isInteger(requestedTickets) || requestedTickets < 1) {
      setBookingError('Please enter a valid whole number of tickets.');
      return;
    }
    setBookingSubmitting(true);
    setBookingError(null);
    try {
      if (mode === 'RESERVE' && onReserve) {
        await onReserve(selectedEvent.id, requestedTickets, idempotencyKey);
        setNotice(
          `Held reservation for ${requestedTickets} ticket(s) for ${selectedEvent.name}. Complete payment in My Bookings.`,
        );
      } else {
        await onBook(selectedEvent.id, requestedTickets, idempotencyKey);
        setNotice(`Booked ${requestedTickets} ticket(s) for ${selectedEvent.name}.`);
      }
      setSelectedEvent(null);
      await loadEvents(page);
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Booking failed');
    } finally {
      setBookingSubmitting(false);
    }
  }

  async function handleConfirmBooking(e: FormEvent) {
    e.preventDefault();
    await submitBooking('INSTANT');
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Upcoming Events</h1>
        <p className="mt-1 text-sm text-slate-600">
          Discover upcoming experiences and reserve general admission tickets.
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
        aria-label="Search and filter events"
        className="mb-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
      >
        <div>
          <label htmlFor="filter-q" className="block text-xs font-medium text-slate-600">
            Search
          </label>
          <input
            id="filter-q"
            type="search"
            placeholder="Name, venue, code"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label
            htmlFor="filter-category"
            className="block text-xs font-medium text-slate-600"
          >
            Category
          </label>
          <input
            id="filter-category"
            type="text"
            placeholder="e.g. Technology"
            value={category}
            onChange={(e) => {
              setPage(1);
              setCategory(e.target.value);
            }}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="filter-venue" className="block text-xs font-medium text-slate-600">
            Venue
          </label>
          <input
            id="filter-venue"
            type="text"
            placeholder="e.g. Bengaluru"
            value={venue}
            onChange={(e) => {
              setPage(1);
              setVenue(e.target.value);
            }}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label
            htmlFor="filter-max-price"
            className="block text-xs font-medium text-slate-600"
          >
            Max price (INR)
          </label>
          <input
            id="filter-max-price"
            type="number"
            min="0"
            value={maxPriceMajor}
            onChange={(e) => {
              setPage(1);
              setMaxPriceMajor(e.target.value);
            }}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="filter-sort" className="block text-xs font-medium text-slate-600">
            Sort by
          </label>
          <select
            id="filter-sort"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'startsAt' | 'priceMinor' | 'name')
            }
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="startsAt">Earliest date</option>
            <option value="priceMinor">Lowest price</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>
      </section>

      {loading ? (
        <p className="text-sm text-slate-600">Loading upcoming events...</p>
      ) : events.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
          No upcoming events match your criteria.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((ev) => (
            <article
              key={ev.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                    {ev.category}
                  </span>
                  <span className="text-xs font-mono text-slate-500">{ev.code}</span>
                </div>
                <h2 className="mt-3 text-lg font-semibold text-slate-900">{ev.name}</h2>
                <p className="mt-1 text-sm text-slate-600">{ev.venue}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {new Date(ev.startsAt).toLocaleString()}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                <div>
                  <p className="text-base font-bold text-slate-900">
                    {formatMinorMoney(ev.priceMinor, ev.currencyCode)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {ev.seatsAvailable > 0
                      ? `${ev.seatsAvailable} seats left`
                      : 'Sold out'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={ev.seatsAvailable <= 0}
                  onClick={() => openBookingDialog(ev)}
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  Book tickets
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm text-slate-600">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="book-dialog-title"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 id="book-dialog-title" className="text-lg font-bold text-slate-900">
              Book {selectedEvent.name}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {selectedEvent.venue} &middot; {selectedEvent.seatsAvailable} seats available
            </p>

            {bookingError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"
              >
                {bookingError}
              </div>
            )}

            <form onSubmit={handleConfirmBooking} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="booking-tickets-input"
                  className="block text-sm font-medium text-slate-700"
                >
                  Number of tickets
                </label>
                <input
                  id="booking-tickets-input"
                  type="number"
                  min={1}
                  max={selectedEvent.seatsAvailable}
                  required
                  value={ticketInput}
                  onChange={(e) => setTicketInput(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Total price</span>
                  <span className="font-bold text-slate-900">
                    {formatMinorMoney(
                      selectedEvent.priceMinor * ticketCount,
                      selectedEvent.currencyCode,
                    )}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                {onReserve && (
                  <button
                    type="button"
                    disabled={bookingSubmitting}
                    onClick={() => void submitBooking('RESERVE')}
                    className="rounded-lg border border-indigo-300 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    Hold reservation
                  </button>
                )}
                <button
                  type="submit"
                  disabled={bookingSubmitting}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {bookingSubmitting ? 'Booking...' : 'Confirm booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
