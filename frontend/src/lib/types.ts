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
  userId: string;
  eventId: string;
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
