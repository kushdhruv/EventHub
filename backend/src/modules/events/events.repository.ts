import type { Prisma, PrismaClient } from '@prisma/client';
import { Prisma as PrismaNamespace } from '@prisma/client';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error';

export interface EventRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
  venue: string;
  category: string;
  startsAt: Date;
  priceMinor: number;
  currencyCode: string;
  seatsAvailable: number;
  createdByUserId: string;
  createdAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
}

export interface CreateEventData {
  code: string;
  name: string;
  description?: string | null;
  venue: string;
  category: string;
  startsAt: Date;
  priceMinor: number;
  currencyCode: string;
  seatsAvailable: number;
  createdByUserId: string;
}

export interface UpdateEventData {
  name?: string;
  description?: string | null;
  venue?: string;
  category?: string;
  startsAt?: Date;
  priceMinor?: number;
  currencyCode?: string;
}

export interface EventSearchCriteria {
  q?: string;
  name?: string;
  venue?: string;
  category?: string;
  startsFrom?: Date;
  startsTo?: Date;
  minPriceMinor?: number;
  maxPriceMinor?: number;
  includePast: boolean;
  now: Date;
  page: number;
  limit: number;
  sortBy: 'startsAt' | 'priceMinor' | 'name' | 'createdAt';
  sortOrder: 'asc' | 'desc';
}

export interface EventsRepository {
  create(data: CreateEventData): Promise<EventRecord>;
  findById(id: string): Promise<EventRecord | null>;
  findByCode(code: string): Promise<EventRecord | null>;
  update(id: string, data: UpdateEventData): Promise<EventRecord>;
  countBookings(eventId: string): Promise<number>;
  deleteById(id: string): Promise<void>;
  search(
    criteria: EventSearchCriteria,
  ): Promise<{ items: EventRecord[]; totalItems: number }>;
}

export class PrismaEventsRepository implements EventsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(data: CreateEventData): Promise<EventRecord> {
    try {
      return await this.prisma.event.create({
        data,
      });
    } catch (error) {
      if (
        error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictError(
          'Event code already exists',
          'EVENT_CODE_ALREADY_EXISTS',
        );
      }
      throw error;
    }
  }

  async findById(id: string): Promise<EventRecord | null> {
    return this.prisma.event.findFirst({
      where: { id, archivedAt: null },
    });
  }

  async findByCode(code: string): Promise<EventRecord | null> {
    return this.prisma.event.findFirst({
      where: { code, archivedAt: null },
    });
  }

  async update(id: string, data: UpdateEventData): Promise<EventRecord> {
    try {
      return await this.prisma.event.update({
        where: { id },
        data,
      });
    } catch (error) {
      if (
        error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundError('Event not found');
      }
      throw error;
    }
  }

  async countBookings(eventId: string): Promise<number> {
    return this.prisma.booking.count({
      where: { eventId },
    });
  }

  async deleteById(id: string): Promise<void> {
    try {
      await this.prisma.event.delete({
        where: { id },
      });
    } catch (error) {
      if (
        error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundError('Event not found');
      }
      throw error;
    }
  }

  async search(
    criteria: EventSearchCriteria,
  ): Promise<{ items: EventRecord[]; totalItems: number }> {
    const andConditions: Prisma.EventWhereInput[] = [{ archivedAt: null }];

    if (!criteria.includePast) {
      andConditions.push({ startsAt: { gt: criteria.now } });
    }
    if (criteria.q) {
      andConditions.push({
        OR: [
          { name: { contains: criteria.q, mode: 'insensitive' } },
          { description: { contains: criteria.q, mode: 'insensitive' } },
          { venue: { contains: criteria.q, mode: 'insensitive' } },
          { code: { contains: criteria.q, mode: 'insensitive' } },
        ],
      });
    }
    if (criteria.name) {
      andConditions.push({ name: { contains: criteria.name, mode: 'insensitive' } });
    }
    if (criteria.venue) {
      andConditions.push({ venue: { contains: criteria.venue, mode: 'insensitive' } });
    }
    if (criteria.category) {
      andConditions.push({
        category: { equals: criteria.category, mode: 'insensitive' },
      });
    }
    if (criteria.startsFrom) {
      andConditions.push({ startsAt: { gte: criteria.startsFrom } });
    }
    if (criteria.startsTo) {
      andConditions.push({ startsAt: { lte: criteria.startsTo } });
    }
    if (criteria.minPriceMinor !== undefined) {
      andConditions.push({ priceMinor: { gte: criteria.minPriceMinor } });
    }
    if (criteria.maxPriceMinor !== undefined) {
      andConditions.push({ priceMinor: { lte: criteria.maxPriceMinor } });
    }

    const where: Prisma.EventWhereInput = { AND: andConditions };
    const skip = (criteria.page - 1) * criteria.limit;

    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        where,
        orderBy: { [criteria.sortBy]: criteria.sortOrder },
        skip,
        take: criteria.limit,
      }),
      this.prisma.event.count({ where }),
    ]);

    return { items, totalItems };
  }
}
