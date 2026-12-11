import { Calendar, MapPin, Search, SlidersHorizontal, Ticket } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Dialog } from '../components/ui/Dialog';
import { formatMinorMoney, majorToMinor } from '../lib/money';
import {
  getCachedValue,
  invalidateCachePrefix,
  setCachedValue,
  useDebouncedValue,
} from '../lib/query-cache';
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

function formatDateBadge(iso: string) {
  const date = new Date(iso);
  return {
    month: date.toLocaleString('en-US', { month: 'short' }).toUpperCase(),
    day: String(date.getDate()).padStart(2, '0'),
    time: date.toLocaleString([], {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export function EventsPage({ onSearch, onBook, onReserve }: EventsPageProps) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [venue, setVenue] = useState('');
  const [maxPriceMajor, setMaxPriceMajor] = useState('');
  const [sortBy, setSortBy] = useState<'startsAt' | 'priceMinor' | 'name'>('startsAt');
  const [page, setPage] = useState(1);

  const debouncedQ = useDebouncedValue(q, 200);
  const debouncedCategory = useDebouncedValue(category, 200);
  const debouncedVenue = useDebouncedValue(venue, 200);
  const debouncedMaxPrice = useDebouncedValue(maxPriceMajor, 200);

  const cacheKey = useMemo(
    () =>
      `events:${JSON.stringify({
        q: debouncedQ.trim(),
        category: debouncedCategory.trim(),
        venue: debouncedVenue.trim(),
        maxPrice: debouncedMaxPrice.trim(),
        sortBy,
        page,
      })}`,
    [debouncedQ, debouncedCategory, debouncedVenue, debouncedMaxPrice, sortBy, page],
  );

  const [events, setEvents] = useState<EventDto[]>(
    () => getCachedValue<PaginatedEventsDto>(cacheKey)?.items ?? [],
  );
  const [totalPages, setTotalPages] = useState<number>(
    () => getCachedValue<PaginatedEventsDto>(cacheKey)?.pagination.totalPages ?? 0,
  );
  const [initialLoading, setInitialLoading] = useState(
    () => getCachedValue<PaginatedEventsDto>(cacheKey) === undefined,
  );
  const [revalidating, setRevalidating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedEvent, setSelectedEvent] = useState<EventDto | null>(null);
  const [ticketInput, setTicketInput] = useState('1');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);

  const ticketCount = Math.max(1, Number.parseInt(ticketInput, 10) || 1);

  const loadEvents = useCallback(
    async (targetPage: number) => {
      const cached = getCachedValue<PaginatedEventsDto>(cacheKey);
      if (cached) {
        setEvents(cached.items);
        setTotalPages(cached.pagination.totalPages);
        setInitialLoading(false);
        setRevalidating(true);
      } else {
        setRevalidating(true);
      }

      setError(null);
      try {
        const parsedMax =
          debouncedMaxPrice.trim() !== '' && !Number.isNaN(Number(debouncedMaxPrice))
            ? majorToMinor(Number(debouncedMaxPrice), 'INR')
            : undefined;
        const result = await onSearch({
          ...(debouncedQ.trim() ? { q: debouncedQ.trim() } : {}),
          ...(debouncedCategory.trim() ? { category: debouncedCategory.trim() } : {}),
          ...(debouncedVenue.trim() ? { venue: debouncedVenue.trim() } : {}),
          ...(parsedMax !== undefined ? { maxPriceMinor: parsedMax } : {}),
          sortBy,
          sortOrder: 'asc',
          page: targetPage,
          limit: 9,
        });
        setCachedValue(cacheKey, result);
        setEvents(result.items);
        setTotalPages(result.pagination.totalPages);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load events');
      } finally {
        setInitialLoading(false);
        setRevalidating(false);
      }
    },
    [
      cacheKey,
      onSearch,
      debouncedQ,
      debouncedCategory,
      debouncedVenue,
      debouncedMaxPrice,
      sortBy,
    ],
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

    const previousEvents = events;
    // Optimistic inventory update for instant perceived feedback
    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === selectedEvent.id
          ? { ...ev, seatsAvailable: Math.max(0, ev.seatsAvailable - requestedTickets) }
          : ev,
      ),
    );

    setBookingSubmitting(true);
    setBookingError(null);
    try {
      if (mode === 'RESERVE' && onReserve) {
        await onReserve(selectedEvent.id, requestedTickets, idempotencyKey);
        setNotice(
          `Held ${requestedTickets} seat(s) for ${selectedEvent.name} for 15 minutes. Complete payment in My Bookings.`,
        );
      } else {
        await onBook(selectedEvent.id, requestedTickets, idempotencyKey);
        setNotice(`Confirmed ${requestedTickets} ticket(s) for ${selectedEvent.name}.`);
      }
      invalidateCachePrefix('events:');
      invalidateCachePrefix('bookings:');
      setSelectedEvent(null);
      void loadEvents(page);
    } catch (err) {
      setEvents(previousEvents);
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
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-950">
            Upcoming Events
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Live box-office availability with atomic seat allocation and instant QR passes.
          </p>
        </div>
        {revalidating && !initialLoading && (
          <span className="inline-flex items-center gap-2 font-mono text-xs text-stone-500">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#0E5A47]" />
            Syncing availability
          </span>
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

      <section
        aria-label="Search and filter events"
        className="relative mb-6 overflow-hidden rounded-xl border border-stone-200 bg-white p-4"
      >
        {revalidating && (
          <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-stone-100">
            <div className="animate-subtle-progress h-full w-1/3 bg-[#0E5A47]" />
          </div>
        )}
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Filter &amp; Sort
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="filter-q" className="block text-xs font-medium text-stone-700">
              Search
            </label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
              <input
                id="filter-q"
                type="search"
                placeholder="Name, venue, code"
                value={q}
                onChange={(e) => {
                  setPage(1);
                  setQ(e.target.value);
                }}
                className="block w-full rounded-lg border border-stone-300 bg-white py-1.5 pl-8 pr-3 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="filter-category"
              className="block text-xs font-medium text-stone-700"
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
              className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
            />
          </div>
          <div>
            <label htmlFor="filter-venue" className="block text-xs font-medium text-stone-700">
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
              className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
            />
          </div>
          <div>
            <label
              htmlFor="filter-max-price"
              className="block text-xs font-medium text-stone-700"
            >
              Max price (INR)
            </label>
            <input
              id="filter-max-price"
              type="number"
              min="0"
              placeholder="Any"
              value={maxPriceMajor}
              onChange={(e) => {
                setPage(1);
                setMaxPriceMajor(e.target.value);
              }}
              className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
            />
          </div>
          <div>
            <label htmlFor="filter-sort" className="block text-xs font-medium text-stone-700">
              Sort by
            </label>
            <select
              id="filter-sort"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'startsAt' | 'priceMinor' | 'name')
              }
              className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-950 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
            >
              <option value="startsAt">Earliest date</option>
              <option value="priceMinor">Lowest price</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>
        </div>
      </section>

      {initialLoading ? (
        <div className="space-y-3" aria-label="Loading events">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-stone-200 bg-white p-5"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <Calendar className="mx-auto h-8 w-8 text-stone-400" />
          <p className="mt-2 text-sm font-medium text-stone-800">
            No upcoming events match your criteria.
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Try clearing a venue, category, or price filter.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {events.map((ev) => {
            const badge = formatDateBadge(ev.startsAt);
            const lowStock = ev.seatsAvailable > 0 && ev.seatsAvailable <= 10;
            return (
              <article
                key={ev.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-stone-200 bg-white p-4 transition hover:border-stone-300 sm:flex-row sm:items-center sm:p-5"
              >
                <div className="flex items-start gap-4">
                  <div className="flex w-14 shrink-0 flex-col items-center rounded-lg border border-stone-200 bg-stone-50 py-2 text-center">
                    <span className="font-mono text-[10px] font-semibold tracking-wider text-stone-500">
                      {badge.month}
                    </span>
                    <span className="font-mono text-xl font-bold tabular-nums text-stone-950">
                      {badge.day}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                        {ev.category}
                      </span>
                      <span className="font-mono text-xs text-stone-500">{ev.code}</span>
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold tracking-tight text-stone-950 sm:text-lg">
                      {ev.name}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-stone-400" />
                        {ev.venue}
                      </span>
                      <span>{badge.time}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-5 border-t border-stone-100 pt-3 sm:border-t-0 sm:pt-0">
                  <div className="sm:text-right">
                    <p className="font-mono text-base font-bold tabular-nums text-stone-950">
                      {formatMinorMoney(ev.priceMinor, ev.currencyCode)}
                    </p>
                    <p
                      className={`mt-0.5 text-xs font-medium tabular-nums ${
                        ev.seatsAvailable === 0
                          ? 'text-red-700'
                          : lowStock
                            ? 'text-amber-700'
                            : 'text-stone-600'
                      }`}
                    >
                      {ev.seatsAvailable > 0
                        ? `${ev.seatsAvailable} seats left`
                        : 'Sold out'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={ev.seatsAvailable <= 0}
                    onClick={() => openBookingDialog(ev)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0E5A47] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0A4637] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
                  >
                    <Ticket className="h-4 w-4" />
                    Book tickets
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="font-mono text-xs text-stone-600 tabular-nums">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-stone-300 bg-white px-3.5 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      <Dialog
        open={selectedEvent !== null}
        onClose={() => setSelectedEvent(null)}
        titleId="book-dialog-title"
        title={selectedEvent ? `Book ${selectedEvent.name}` : 'Book tickets'}
        subtitle={
          selectedEvent
            ? `${selectedEvent.venue} · ${selectedEvent.seatsAvailable} seats available`
            : undefined
        }
      >
        {selectedEvent && (
          <>
            {bookingError && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {bookingError}
              </div>
            )}

            <form onSubmit={handleConfirmBooking} className="space-y-4">
              <div>
                <label
                  htmlFor="booking-tickets-input"
                  className="block text-sm font-medium text-stone-800"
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
                  className="mt-1.5 block w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm tabular-nums focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
                />
              </div>

              <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-sm">
                <div className="flex justify-between text-stone-600">
                  <span>Unit price</span>
                  <span className="font-mono tabular-nums">
                    {formatMinorMoney(
                      selectedEvent.priceMinor,
                      selectedEvent.currencyCode,
                    )}
                  </span>
                </div>
                <div className="mt-2 flex justify-between border-t border-stone-200 pt-2">
                  <span className="font-medium text-stone-800">Total price</span>
                  <span className="font-mono font-bold tabular-nums text-stone-950">
                    {formatMinorMoney(
                      selectedEvent.priceMinor * ticketCount,
                      selectedEvent.currencyCode,
                    )}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                >
                  Close
                </button>
                {onReserve && (
                  <button
                    type="button"
                    disabled={bookingSubmitting}
                    onClick={() => void submitBooking('RESERVE')}
                    className="rounded-lg border border-stone-900 bg-white px-4 py-2 text-sm font-semibold text-stone-900 hover:bg-stone-100 disabled:opacity-50"
                  >
                    Hold reservation
                  </button>
                )}
                <button
                  type="submit"
                  disabled={bookingSubmitting}
                  className="rounded-lg bg-[#0E5A47] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0A4637] disabled:opacity-50"
                >
                  {bookingSubmitting ? 'Booking...' : 'Confirm booking'}
                </button>
              </div>
            </form>
          </>
        )}
      </Dialog>
    </main>
  );
}
