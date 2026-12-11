export type UserRole = 'USER' | 'ADMIN';
export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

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
  event: {
    id: string;
    code: string;
    name: string;
    venue: string;
    category: string;
    startsAt: string;
  };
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
  venue: string;
  category: string;
  startsAt: string;
  priceMinor: number;
  currencyCode?: string;
  seatsAvailable: number;
}

export interface UpdateEventPayload {
  name?: string;
  venue?: string;
  category?: string;
  startsAt?: string;
  priceMinor?: number;
  currencyCode?: string;
}
