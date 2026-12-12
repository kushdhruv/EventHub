export type UserRole = 'USER' | 'ADMIN';
export type BookingStatus =
  | 'RESERVED'
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'EXPIRED';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
export type RefundStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';
export type TicketStatus = 'ISSUED' | 'USED' | 'CANCELLED';
export type NotificationStatus = 'PENDING' | 'SENT' | 'FAILED';

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  preferredCurrency?: string;
  createdAt: string;
}

export interface EventDto {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  venue: string;
  category: string;
  startsAt: string;
  priceMinor: number;
  currencyCode: string;
  displayPriceMinor?: number;
  displayCurrencyCode?: string;
  seatsAvailable: number;
  createdByUserId: string;
}

export interface PaginatedEventsDto {
  items: EventDto[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface BookingDto {
  id: string;
  referenceCode?: string | null;
  userId: string;
  eventId: string;
  categoryId?: string | null;
  categoryName?: string | null;
  seatLabels?: string[];
  tickets: number;
  unitPriceMinor: number;
  totalPriceMinor: number;
  currencyCode: string;
  bookedAt: string;
  status: BookingStatus;
  cancelledAt: string | null;
  expiresAt?: string | null;
  event: {
    id: string;
    code: string;
    name: string;
    venue: string;
    category: string;
    startsAt: string;
  };
}

export interface PaymentDto {
  id: string;
  bookingId: string;
  provider: string;
  providerReference: string | null;
  amountMinor: number;
  currencyCode: string;
  paymentStatus: PaymentStatus;
  createdAt: string;
}

export interface RefundDto {
  id: string;
  paymentId: string;
  bookingId: string;
  amountMinor: number;
  currencyCode: string;
  refundStatus: RefundStatus;
  reason: string;
  createdAt: string;
}

export interface TicketDto {
  id: string;
  bookingId: string;
  eventId: string;
  ticketNumber: number;
  uniqueTicketCode: string;
  qrPayloadToken: string;
  ticketStatus: TicketStatus;
  issuedAt: string;
  usedAt: string | null;
}

export interface NotificationDto {
  id: string;
  eventType: string;
  channel: 'EMAIL' | 'SMS';
  recipient: string;
  subject: string;
  body: string;
  status: NotificationStatus;
  sentAt: string | null;
  createdAt: string;
}

export interface SearchEventsParams {
  q?: string;
  category?: string;
  venue?: string;
  minPriceMinor?: number;
  maxPriceMinor?: number;
  includePast?: 'true' | 'false';
  page?: number;
  limit?: number;
  sortBy?: 'startsAt' | 'priceMinor' | 'name' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  displayCurrency?: string;
}

export type ExternalProvider = 'GOOGLE' | 'GITHUB';

export interface RecommendationItemDto {
  event: EventDto;
  reason: string;
}

export interface AnalyticsSummaryDto {
  totals: {
    impressions: number;
    views: number;
    searches: number;
    bookingsConfirmed: number;
    bookingsCancelled: number;
    conversionRatePercent: number;
  };
  categoryBreakdown: Array<{
    category: string;
    bookings: number;
    ticketsSold: number;
    revenueMinor: number;
  }>;
  topEvents: Array<{
    eventId: string;
    code: string;
    name: string;
    bookings: number;
    ticketsSold: number;
    revenueMinor: number;
    seatsRemaining: number;
  }>;
}

export interface CreateEventPayload {
  code: string;
  name: string;
  description?: string | null;
  venue: string;
  category: string;
  startsAt: string;
  priceMinor: number;
  currencyCode?: string;
  seatsAvailable: number;
}

export interface UpdateEventPayload {
  name?: string;
  description?: string | null;
  venue?: string;
  category?: string;
  startsAt?: string;
  priceMinor?: number;
  currencyCode?: string;
}

export interface TicketCategoryDto {
  id: string;
  eventId: string;
  name: string;
  description?: string | null;
  priceMinor: number;
  currencyCode: string;
  capacity: number;
  seatsAvailable: number;
}

export interface EventSeatDto {
  id: string;
  eventId: string;
  categoryId?: string | null;
  section: string;
  rowLabel: string;
  seatNumber: number;
  seatCode: string;
  status: 'AVAILABLE' | 'RESERVED' | 'BOOKED';
}

export interface EventOptionsDto {
  categories: TicketCategoryDto[];
  seats: EventSeatDto[];
}

export interface WaitlistEntryDto {
  id: string;
  eventId: string;
  categoryId?: string | null;
  requestedTickets: number;
  status: 'WAITING' | 'PROMOTED' | 'EXPIRED' | 'CANCELLED';
  promotedBookingId?: string | null;
  expiresAt?: string | null;
  createdAt: string;
  position: number | null;
  event: {
    id: string;
    code: string;
    name: string;
    venue: string;
    startsAt: string;
  };
  ticketCategory?: { id: string; name: string } | null;
}
