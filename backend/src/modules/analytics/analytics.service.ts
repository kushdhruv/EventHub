import type { PrismaClient } from '@prisma/client';
import type {
  AuthorizationService,
  AuthSubject,
} from '../../shared/authorization/policy';
import type { Clock } from '../../shared/clock/clock';
import type { CurrencyService } from '../../shared/money/currency.service';
import type { TrackAnalyticsInput } from './analytics.schemas';

export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly authz: AuthorizationService,
    private readonly clock: Clock,
    private readonly currencyService: CurrencyService,
  ) {}

  async trackInteraction(
    userId: string | undefined,
    input: TrackAnalyticsInput,
  ): Promise<void> {
    await this.prisma.analyticsEvent
      .create({
        data: {
          eventType: input.eventType,
          userId: userId ?? null,
          eventId: input.eventId ?? null,
          category: input.category ?? null,
          queryText: input.queryText ?? null,
        },
      })
      .catch(() => undefined);
  }

  async recordDomainAnalytics(params: {
    eventType: 'BOOKING_CONFIRMED' | 'BOOKING_CANCELLED';
    userId: string;
    eventId: string;
    tickets: number;
    totalPriceMinor?: number;
  }): Promise<void> {
    const event = await this.prisma.event
      .findUnique({
        where: { id: params.eventId },
        select: { category: true },
      })
      .catch(() => null);

    await this.prisma.analyticsEvent
      .create({
        data: {
          eventType: params.eventType,
          userId: params.userId,
          eventId: params.eventId,
          category: event?.category ?? null,
          metadata: {
            tickets: params.tickets,
            ...(params.totalPriceMinor !== undefined
              ? { totalPriceMinor: params.totalPriceMinor }
              : {}),
          },
        },
      })
      .catch(() => undefined);
  }

  async getAdminSummary(subject: AuthSubject) {
    this.authz.assertCan(subject, 'event:manage');

    const [impressions, views, searches, bookingsConfirmed, bookingsCancelled] =
      await Promise.all([
        this.prisma.analyticsEvent.count({
          where: { eventType: 'EVENT_IMPRESSION' },
        }),
        this.prisma.analyticsEvent.count({
          where: { eventType: 'EVENT_VIEW' },
        }),
        this.prisma.analyticsEvent.count({
          where: { eventType: 'SEARCH_QUERY' },
        }),
        this.prisma.booking.count({ where: { status: 'CONFIRMED' } }),
        this.prisma.booking.count({ where: { status: 'CANCELLED' } }),
      ]);

    const confirmedBookings = await this.prisma.booking.findMany({
      where: { status: 'CONFIRMED' },
      select: {
        eventId: true,
        tickets: true,
        totalPriceMinor: true,
        event: { select: { code: true, name: true, category: true, seatsAvailable: true } },
      },
    });

    const catMap = new Map<
      string,
      { category: string; bookings: number; ticketsSold: number; revenueMinor: number }
    >();
    const eventMap = new Map<
      string,
      {
        eventId: string;
        code: string;
        name: string;
        bookings: number;
        ticketsSold: number;
        revenueMinor: number;
        seatsRemaining: number;
      }
    >();

    for (const bk of confirmedBookings) {
      const cat = bk.event.category;
      const catEntry = catMap.get(cat) ?? {
        category: cat,
        bookings: 0,
        ticketsSold: 0,
        revenueMinor: 0,
      };
      catEntry.bookings += 1;
      catEntry.ticketsSold += bk.tickets;
      catEntry.revenueMinor += bk.totalPriceMinor;
      catMap.set(cat, catEntry);

      const evEntry = eventMap.get(bk.eventId) ?? {
        eventId: bk.eventId,
        code: bk.event.code,
        name: bk.event.name,
        bookings: 0,
        ticketsSold: 0,
        revenueMinor: 0,
        seatsRemaining: bk.event.seatsAvailable,
      };
      evEntry.bookings += 1;
      evEntry.ticketsSold += bk.tickets;
      evEntry.revenueMinor += bk.totalPriceMinor;
      eventMap.set(bk.eventId, evEntry);
    }

    const conversionRatePercent =
      views > 0 ? Number(((bookingsConfirmed / views) * 100).toFixed(1)) : 0;

    return {
      totals: {
        impressions,
        views,
        searches,
        bookingsConfirmed,
        bookingsCancelled,
        conversionRatePercent,
      },
      categoryBreakdown: Array.from(catMap.values()).sort(
        (a, b) => b.ticketsSold - a.ticketsSold,
      ),
      topEvents: Array.from(eventMap.values())
        .sort((a, b) => b.revenueMinor - a.revenueMinor)
        .slice(0, 5),
    };
  }

  async getRecommendations(
    subject: AuthSubject,
    limit = 4,
    displayCurrency?: string,
  ) {
    this.authz.assertCan(subject, 'event:read');
    const now = this.clock.now();

    const [upcomingEvents, userBookings, userViews, popularCounts] =
      await Promise.all([
        this.prisma.event.findMany({
          where: {
            archivedAt: null,
            startsAt: { gt: now },
            seatsAvailable: { gt: 0 },
          },
          orderBy: { startsAt: 'asc' },
          take: 50,
        }),
        this.prisma.booking.findMany({
          where: { userId: subject.userId, status: { in: ['CONFIRMED', 'RESERVED'] } },
          select: { eventId: true, event: { select: { category: true } } },
        }),
        this.prisma.analyticsEvent.findMany({
          where: { userId: subject.userId, eventType: 'EVENT_VIEW' },
          select: { category: true },
          take: 50,
        }),
        this.prisma.booking.groupBy({
          by: ['eventId'],
          where: { status: 'CONFIRMED' },
          _sum: { tickets: true },
        }),
      ]);

    const bookedEventIds = new Set(userBookings.map((b) => b.eventId));
    const categoryAffinity = new Map<string, number>();
    for (const bk of userBookings) {
      const cat = bk.event.category;
      categoryAffinity.set(cat, (categoryAffinity.get(cat) ?? 0) + 5);
    }
    for (const view of userViews) {
      if (view.category) {
        categoryAffinity.set(view.category, (categoryAffinity.get(view.category) ?? 0) + 2);
      }
    }

    const popularityMap = new Map(
      popularCounts.map((row) => [row.eventId, row._sum.tickets ?? 0]),
    );

    const scored = upcomingEvents
      .filter((ev) => !bookedEventIds.has(ev.id))
      .map((ev) => {
        const affinity = categoryAffinity.get(ev.category) ?? 0;
        const popularity = popularityMap.get(ev.id) ?? 0;
        const lowStockBonus = ev.seatsAvailable <= 12 ? 3 : 0;
        const score = affinity * 10 + popularity * 2 + lowStockBonus;

        const reason =
          affinity > 0
            ? `Matches your interest in ${ev.category}`
            : lowStockBonus > 0
              ? 'Only a few seats left'
              : popularity > 0
                ? 'Popular with attendees'
                : 'Upcoming pick';

        const converted = displayCurrency
          ? this.currencyService.convertMinor(
              ev.priceMinor,
              ev.currencyCode,
              displayCurrency,
            )
          : null;

        return {
          score,
          reason,
          event: {
            ...ev,
            ...(converted
              ? {
                  displayPriceMinor: converted.amountMinor,
                  displayCurrencyCode: converted.currencyCode,
                }
              : {}),
          },
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ event, reason }) => ({ event, reason }));

    return { items: scored };
  }
}
