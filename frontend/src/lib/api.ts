import type {
  AnalyticsSummaryDto,
  BookingDto,
  CreateEventPayload,
  EventDto,
  EventOptionsDto,
  EventSeatDto,
  ExternalProvider,
  NotificationDto,
  PaginatedEventsDto,
  PaymentDto,
  RecommendationItemDto,
  RefundDto,
  SearchEventsParams,
  TicketCategoryDto,
  TicketDto,
  UpdateEventPayload,
  UserDto,
  WaitlistEntryDto,
} from './types';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = (await response.json().catch(() => ({}))) as {
    error?: { message?: string; code?: string };
  };

  if (!response.ok) {
    throw new ApiClientError(
      data.error?.message ?? 'Request failed',
      response.status,
      data.error?.code ?? 'API_ERROR',
    );
  }

  return data as T;
}

export const apiClient = {
  async register(input: { name: string; email: string; password: string }) {
    return requestJson<{ user: UserDto; token: string }>('/auth/register', {
      method: 'POST',
      body: input,
    });
  },

  async login(input: { email: string; password: string }) {
    return requestJson<{ user: UserDto; token: string }>('/auth/login', {
      method: 'POST',
      body: input,
    });
  },

  async getMe(token: string) {
    return requestJson<{ user: UserDto }>('/auth/me', { token });
  },

  async searchEvents(token: string, params: SearchEventsParams = {}) {
    const searchParams = new URLSearchParams();
    for (const [key, val] of Object.entries(params)) {
      if (val !== undefined && val !== '') {
        searchParams.set(key, String(val));
      }
    }
    const qs = searchParams.toString();
    return requestJson<PaginatedEventsDto>(
      `/events${qs ? `?${qs}` : ''}`,
      { token },
    );
  },

  async createEvent(token: string, payload: CreateEventPayload) {
    const res = await requestJson<{ event: EventDto }>('/events', {
      method: 'POST',
      token,
      body: payload,
    });
    return res.event;
  },

  async updateEvent(token: string, id: string, payload: UpdateEventPayload) {
    const res = await requestJson<{ event: EventDto }>(`/events/${id}`, {
      method: 'PATCH',
      token,
      body: payload,
    });
    return res.event;
  },

  async addInventory(token: string, id: string, additionalSeats: number) {
    const res = await requestJson<{ event: EventDto }>(
      `/events/${id}/inventory`,
      {
        method: 'POST',
        token,
        body: { additionalSeats },
      },
    );
    return res.event;
  },

  async deleteEvent(token: string, id: string) {
    await requestJson<void>(`/events/${id}`, {
      method: 'DELETE',
      token,
    });
  },

  async createBooking(
    token: string,
    eventId: string,
    tickets: number,
    idempotencyKey: string,
    options?: { categoryId?: string; seatIds?: string[] },
  ) {
    const res = await requestJson<{ booking: BookingDto }>('/bookings', {
      method: 'POST',
      token,
      body: {
        eventId,
        tickets,
        ...(options?.categoryId ? { categoryId: options.categoryId } : {}),
        ...(options?.seatIds?.length ? { seatIds: options.seatIds } : {}),
      },
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    return res.booking;
  },

  async reserveBooking(
    token: string,
    eventId: string,
    tickets: number,
    idempotencyKey: string,
    options?: { categoryId?: string; seatIds?: string[] },
  ) {
    const res = await requestJson<{ booking: BookingDto }>('/bookings/reserve', {
      method: 'POST',
      token,
      body: {
        eventId,
        tickets,
        ...(options?.categoryId ? { categoryId: options.categoryId } : {}),
        ...(options?.seatIds?.length ? { seatIds: options.seatIds } : {}),
      },
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    return res.booking;
  },

  async getEventOptions(token: string, eventId: string) {
    return requestJson<EventOptionsDto>(`/events/${eventId}/options`, { token });
  },

  async createCategory(
    token: string,
    eventId: string,
    payload: {
      name: string;
      description?: string;
      priceMinor: number;
      capacity: number;
    },
  ) {
    const res = await requestJson<{ category: TicketCategoryDto }>(
      `/events/${eventId}/categories`,
      { method: 'POST', token, body: payload },
    );
    return res.category;
  },

  async generateSeats(
    token: string,
    eventId: string,
    payload: {
      section?: string;
      rows: string[];
      seatsPerRow: number;
      categoryId?: string;
    },
  ) {
    const res = await requestJson<{ seats: EventSeatDto[] }>(
      `/events/${eventId}/seats/generate`,
      { method: 'POST', token, body: payload },
    );
    return res.seats;
  },

  async joinWaitlist(
    token: string,
    eventId: string,
    tickets: number,
    categoryId?: string,
  ) {
    return requestJson<{ entry: WaitlistEntryDto; position: number }>(
      `/events/${eventId}/waitlist`,
      {
        method: 'POST',
        token,
        body: { tickets, ...(categoryId ? { categoryId } : {}) },
      },
    );
  },

  async listWaitlist(token: string) {
    const res = await requestJson<{ items: WaitlistEntryDto[] }>('/waitlist', {
      token,
    });
    return res.items;
  },

  async leaveWaitlist(token: string, entryId: string) {
    await requestJson<void>(`/waitlist/${entryId}`, {
      method: 'DELETE',
      token,
    });
  },

  async listBookings(token: string) {
    const res = await requestJson<{ items: BookingDto[] }>('/bookings', {
      token,
    });
    return res.items;
  },

  async cancelBooking(token: string, bookingId: string) {
    const res = await requestJson<{ booking: BookingDto }>(
      `/bookings/${bookingId}/cancel`,
      {
        method: 'POST',
        token,
      },
    );
    return res.booking;
  },

  async initiatePayment(
    token: string,
    bookingId: string,
    idempotencyKey: string,
  ) {
    return requestJson<{ payment: PaymentDto; checkoutUrl?: string }>(
      `/bookings/${bookingId}/payments`,
      {
        method: 'POST',
        token,
        headers: { 'Idempotency-Key': idempotencyKey },
      },
    );
  },

  async listPayments(token: string, bookingId: string) {
    const res = await requestJson<{ items: PaymentDto[] }>(
      `/bookings/${bookingId}/payments`,
      { token },
    );
    return res.items;
  },

  async requestRefund(
    token: string,
    bookingId: string,
    payload: { amountMinor?: number; reason: string },
    idempotencyKey: string,
  ) {
    const res = await requestJson<{ refund: RefundDto }>(
      `/bookings/${bookingId}/refunds`,
      {
        method: 'POST',
        token,
        body: payload,
        headers: { 'Idempotency-Key': idempotencyKey },
      },
    );
    return res.refund;
  },

  async listTickets(token: string, bookingId: string) {
    const res = await requestJson<{ items: TicketDto[] }>(
      `/bookings/${bookingId}/tickets`,
      { token },
    );
    return res.items;
  },

  async verifyTicket(token: string, qrPayloadToken: string) {
    return requestJson<{ verified: boolean; ticket: TicketDto }>(
      '/tickets/verify',
      {
        method: 'POST',
        token,
        body: { qrPayloadToken },
      },
    );
  },

  async listNotifications(token: string) {
    const res = await requestJson<{ items: NotificationDto[] }>(
      '/notifications',
      { token },
    );
    return res.items;
  },

  async reconcilePayments(token: string) {
    return requestJson<{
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
    }>('/admin/payments/reconcile', {
      method: 'POST',
      token,
    });
  },

  async runBackgroundJobs(token: string) {
    return requestJson<{
      skipped: boolean;
      expiredCount?: number;
      publishedOutboxCount?: number;
    }>('/admin/jobs/run', {
      method: 'POST',
      token,
    });
  },

  async externalDemoLogin(
    provider: ExternalProvider,
    profile: { providerSubject: string; email: string; name: string },
  ) {
    const tokenRes = await requestJson<{ idToken: string }>(
      '/auth/external/demo-token',
      {
        method: 'POST',
        body: { provider, ...profile },
      },
    );
    return requestJson<{ user: UserDto; token: string }>('/auth/external', {
      method: 'POST',
      body: { provider, idToken: tokenRes.idToken },
    });
  },

  async updatePreferredCurrency(token: string, preferredCurrency: string) {
    const res = await requestJson<{ user: UserDto }>('/users/me/preferences', {
      method: 'PATCH',
      token,
      body: { preferredCurrency },
    });
    return res.user;
  },

  async getRecommendations(token: string, displayCurrency?: string) {
    const qs = displayCurrency
      ? `?displayCurrency=${encodeURIComponent(displayCurrency)}`
      : '';
    const res = await requestJson<{ items: RecommendationItemDto[] }>(
      `/events/recommendations${qs}`,
      { token },
    );
    return res.items;
  },

  async trackAnalytics(
    token: string,
    payload: {
      eventType: 'EVENT_IMPRESSION' | 'EVENT_VIEW' | 'SEARCH_QUERY';
      eventId?: string;
      category?: string;
      queryText?: string;
    },
  ) {
    await requestJson<void>('/analytics/track', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  async getAnalyticsSummary(token: string) {
    return requestJson<AnalyticsSummaryDto>('/analytics/summary', { token });
  },
};
