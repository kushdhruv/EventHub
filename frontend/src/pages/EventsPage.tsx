import {
  Calendar,
  Clock,
  Laptop,
  MapPin,
  Minus,
  Music,
  Palette,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Wrench,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Dialog } from '../components/ui/Dialog';
import { getEventCover } from '../lib/event-media';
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

const QUICK_CATEGORIES = [
  { label: 'All Events', value: '', icon: Sparkles },
  { label: 'Music', value: 'Music', icon: Music },
  { label: 'Technology', value: 'Technology', icon: Laptop },
  { label: 'Workshop', value: 'Workshop', icon: Wrench },
  { label: 'Art & Culture', value: 'Art & Culture', icon: Palette },
];

function formatDateBadge(iso: string) {
  const date = new Date(iso);
  return {
    month: date.toLocaleString('en-US', { month: 'short' }).toUpperCase(),
    day: String(date.getDate()).padStart(2, '0'),
    time: date.toLocaleString('en-IN', {
      weekday: 'short',
      hour: 'numeric',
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
  const [showMoreFilters, setShowMoreFilters] = useState(false);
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

  function adjustTickets(delta: number) {
    if (!selectedEvent) return;
    const next = Math.min(selectedEvent.seatsAvailable, Math.max(1, ticketCount + delta));
    setTicketInput(String(next));
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-950 sm:text-3xl">
            Explore Events
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Pick an event, see open seats right away, and get your QR pass on your phone.
          </p>
        </div>
        {revalidating && !initialLoading && (
          <span className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-medium text-stone-600">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#0E5A47]" />
            Updating seats
          </span>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="mb-5 rounded-xl border border-emerald-200 bg-[#ECF5F2] px-4 py-3 text-sm font-medium text-[#0E5A47]"
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <section aria-label="Search and filter events" className="mb-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          {QUICK_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = category.toLowerCase() === cat.value.toLowerCase();
            return (
              <button
                key={cat.label}
                type="button"
                onClick={() => {
                  setPage(1);
                  setCategory(cat.value);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                  active
                    ? 'border-[#0E5A47] bg-[#0E5A47] text-white'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-stone-200 bg-white p-3 sm:p-4">
          {revalidating && (
            <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-stone-100">
              <div className="animate-subtle-progress h-full w-1/3 bg-[#0E5A47]" />
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <label htmlFor="filter-q" className="sr-only">
                Search events
              </label>
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
              <input
                id="filter-q"
                type="search"
                placeholder="Search by event name or city..."
                value={q}
                onChange={(e) => {
                  setPage(1);
                  setQ(e.target.value);
                }}
                className="block w-full rounded-xl border border-stone-200 bg-stone-50/60 py-2 pl-9 pr-3 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="filter-sort" className="sr-only">
                Sort by
              </label>
              <select
                id="filter-sort"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'startsAt' | 'priceMinor' | 'name')
                }
                className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
              >
                <option value="startsAt">Soonest first</option>
                <option value="priceMinor">Lowest price</option>
                <option value="name">Name (A–Z)</option>
              </select>

              <button
                type="button"
                aria-expanded={showMoreFilters}
                onClick={() => setShowMoreFilters((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                  showMoreFilters || venue || maxPriceMajor
                    ? 'border-[#0E5A47] bg-[#ECF5F2] text-[#0E5A47]'
                    : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                Filters
              </button>
            </div>
          </div>

          {showMoreFilters && (
            <div className="mt-3 grid gap-3 border-t border-stone-100 pt-3 sm:grid-cols-3">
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
                  className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="filter-venue" className="block text-xs font-medium text-stone-700">
                  City or venue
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
                  className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none"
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
                  placeholder="Any budget"
                  value={maxPriceMajor}
                  onChange={(e) => {
                    setPage(1);
                    setMaxPriceMajor(e.target.value);
                  }}
                  className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm text-stone-950 placeholder:text-stone-400 focus:border-[#0E5A47] focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {initialLoading ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3" aria-label="Loading events">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-80 animate-pulse rounded-2xl border border-stone-200 bg-white"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-500">
            <Calendar className="h-6 w-6" />
          </div>
          <p className="mt-3 text-base font-semibold text-stone-900">
            No events match that search
          </p>
          <p className="mt-1 text-sm text-stone-500">
            Try picking All Events or clearing your search box.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {events.map((ev) => {
            const badge = formatDateBadge(ev.startsAt);
            const cover = getEventCover(ev.category);
            const lowStock = ev.seatsAvailable > 0 && ev.seatsAvailable <= 10;
            const soldOut = ev.seatsAvailable <= 0;

            return (
              <article
                key={ev.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white transition hover:border-stone-300"
              >
                <div className="relative aspect-[16/9] overflow-hidden bg-stone-100">
                  <img
                    src={cover.src}
                    alt={cover.alt}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/55 via-transparent to-stone-950/20" />
                  <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-stone-900 backdrop-blur-sm">
                    {ev.category}
                  </span>
                  <div className="absolute right-3 top-3 flex w-12 flex-col items-center rounded-xl bg-white/95 py-1.5 text-center backdrop-blur-sm">
                    <span className="font-mono text-[10px] font-bold tracking-wider text-[#0E5A47]">
                      {badge.month}
                    </span>
                    <span className="font-mono text-base font-bold leading-tight tabular-nums text-stone-950">
                      {badge.day}
                    </span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-stone-950">
                      {ev.name}
                    </h2>
                    {ev.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-stone-600">
                        {ev.description}
                      </p>
                    )}

                    <div className="mt-2.5 space-y-1.5 text-sm text-stone-600">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 shrink-0 text-stone-400" />
                        <span className="truncate">{ev.venue}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Clock className="h-4 w-4 shrink-0 text-stone-400" />
                        <span>{badge.time}</span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-stone-100 pt-4">
                    <div>
                      <p className="font-mono text-lg font-bold tabular-nums text-stone-950">
                        {formatMinorMoney(ev.priceMinor, ev.currencyCode)}
                      </p>
                      <p
                        className={`mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium tabular-nums ${
                          soldOut
                            ? 'text-red-700'
                            : lowStock
                              ? 'text-amber-700'
                              : 'text-[#0E5A47]'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            soldOut
                              ? 'bg-red-600'
                              : lowStock
                                ? 'bg-amber-500'
                                : 'bg-[#0E5A47]'
                          }`}
                        />
                        {soldOut ? 'Sold out' : `${ev.seatsAvailable} seats left`}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={soldOut}
                      onClick={() => openBookingDialog(ev)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#0E5A47] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0A4637] disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                    >
                      <Ticket className="h-4 w-4" />
                      Book tickets
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-7 flex items-center justify-center gap-3">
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
        title={selectedEvent ? selectedEvent.name : 'Book tickets'}
        subtitle={
          selectedEvent
            ? `${selectedEvent.venue} · ${selectedEvent.seatsAvailable} seats open`
            : undefined
        }
      >
        {selectedEvent && (
          <>
            <div className="mb-4 overflow-hidden rounded-xl border border-stone-200">
              <img
                src={getEventCover(selectedEvent.category).src}
                alt={getEventCover(selectedEvent.category).alt}
                className="h-28 w-full object-cover"
              />
            </div>

            {selectedEvent.description && (
              <p className="mb-4 text-sm leading-relaxed text-stone-600">
                {selectedEvent.description}
              </p>
            )}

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
                <div className="mt-1.5 flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease tickets"
                    onClick={() => adjustTickets(-1)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    id="booking-tickets-input"
                    type="number"
                    min={1}
                    max={selectedEvent.seatsAvailable}
                    required
                    value={ticketInput}
                    onChange={(e) => setTicketInput(e.target.value)}
                    className="block h-10 w-full rounded-lg border border-stone-300 px-3 text-center font-mono text-base font-semibold tabular-nums focus:border-[#0E5A47] focus:outline-none focus:ring-2 focus:ring-[#0E5A47]/20"
                  />
                  <button
                    type="button"
                    aria-label="Increase tickets"
                    onClick={() => adjustTickets(1)}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm">
                <div className="flex justify-between text-stone-600">
                  <span>Price per ticket</span>
                  <span className="font-mono tabular-nums">
                    {formatMinorMoney(
                      selectedEvent.priceMinor,
                      selectedEvent.currencyCode,
                    )}
                  </span>
                </div>
                <div className="mt-2 flex justify-between border-t border-stone-200 pt-2">
                  <span className="font-semibold text-stone-900">Total to pay</span>
                  <span className="font-mono text-base font-bold tabular-nums text-stone-950">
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
