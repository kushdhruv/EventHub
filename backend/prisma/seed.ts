import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { Argon2PasswordHasher } from '../src/modules/identity/password-hasher';
import { QrTokenService } from '../src/modules/ticketing/qr-token';

const prisma = new PrismaClient();
const hasher = new Argon2PasswordHasher();
const qrService = new QrTokenService(
  process.env.QR_SIGNING_SECRET ?? 'dev-qr-signing-secret-change-in-production',
);

async function main(): Promise<void> {
  const adminPasswordHash = await hasher.hash('Admin@12345');
  const userPasswordHash = await hasher.hash('User@12345');

  const admin = await prisma.user.upsert({
    where: { email: 'admin@eventhub.local' },
    update: { passwordHash: adminPasswordHash },
    create: {
      name: 'EventHub Admin',
      email: 'admin@eventhub.local',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
    },
  });

  const attendee = await prisma.user.upsert({
    where: { email: 'user@eventhub.local' },
    update: { name: 'Aarav Mehta', passwordHash: userPasswordHash },
    create: {
      name: 'Aarav Mehta',
      email: 'user@eventhub.local',
      passwordHash: userPasswordHash,
      role: 'USER',
    },
  });

  await prisma.user.upsert({
    where: { email: 'priya@eventhub.local' },
    update: { name: 'Priya Nair', passwordHash: userPasswordHash },
    create: {
      name: 'Priya Nair',
      email: 'priya@eventhub.local',
      passwordHash: userPasswordHash,
      role: 'USER',
    },
  });

  const now = Date.now();
  const days = (n: number, hour = 19) => {
    const d = new Date(now + n * 86_400_000);
    d.setHours(hour, 0, 0, 0);
    return d;
  };

  const sampleEvents = [
    {
      code: 'TECH-AI-BLR26',
      name: 'AI Builders & Product Craft Summit',
      description:
        'A full-day gathering of engineers, founders, and product designers sharing real-world LLM architecture, latency tuning, and live system demos.',
      venue: 'Bengaluru International Centre, Indiranagar',
      category: 'Technology',
      startsAt: days(4, 10),
      priceMinor: 149900,
      currencyCode: 'INR',
      seatsAvailable: 94,
      createdByUserId: admin.id,
    },
    {
      code: 'MUSIC-JAZZ-MUM26',
      name: 'Moonlight Jazz & Vinyl Listening Night',
      description:
        'Intimate candlelit sets by the Mumbai Jazz Quartet paired with rare acoustic vinyl pressings and artisanal courtyard refreshments.',
      venue: 'Royal Opera House, Girgaon, Mumbai',
      category: 'Music',
      startsAt: days(6, 20),
      priceMinor: 119900,
      currencyCode: 'INR',
      seatsAvailable: 8,
      createdByUserId: admin.id,
    },
    {
      code: 'WORK-POTTERY-26',
      name: 'Sunday Wheel Pottery & Matcha Studio',
      description:
        'Beginner-friendly hands-on ceramic throwing session led by studio potters. Take home two glazed mugs plus complimentary ceremonial matcha.',
      venue: 'Clayworks Courtyard, Koramangala, Bengaluru',
      category: 'Workshop',
      startsAt: days(8, 11),
      priceMinor: 89900,
      currencyCode: 'INR',
      seatsAvailable: 14,
      createdByUserId: admin.id,
    },
    {
      code: 'MUSIC-INDIE-DEL26',
      name: 'Sunset Acoustic & Indie Folk Showcase',
      description:
        'Open-air amphitheatre evening featuring three acclaimed acoustic duos, warm string arrangements, and local craft food stalls.',
      venue: 'Stein Auditorium Lawn, India Habitat Centre, New Delhi',
      category: 'Music',
      startsAt: days(10, 18),
      priceMinor: 99900,
      currencyCode: 'INR',
      seatsAvailable: 52,
      createdByUserId: admin.id,
    },
    {
      code: 'ART-GALLERY-MUM26',
      name: 'Monsoon Light: Contemporary Art Walkthrough',
      description:
        'Curator-guided after-hours tour through textile sculptures, architectural photography, and an interactive light installation.',
      venue: 'Jehangir Art Precinct, Kala Ghoda, Mumbai',
      category: 'Art & Culture',
      startsAt: days(12, 17),
      priceMinor: 59900,
      currencyCode: 'INR',
      seatsAvailable: 35,
      createdByUserId: admin.id,
    },
    {
      code: 'TECH-DESIGN-HYD26',
      name: 'Design Systems & Accessible Web Conf',
      description:
        'Practical talks and live critiques on typography tokens, motion restraint, keyboard navigation, and fast cross-device interfaces.',
      venue: 'T-Hub Auditorium, HITEC City, Hyderabad',
      category: 'Technology',
      startsAt: days(15, 10),
      priceMinor: 129900,
      currencyCode: 'INR',
      seatsAvailable: 68,
      createdByUserId: admin.id,
    },
    {
      code: 'WORK-SOURDOUGH-26',
      name: 'Artisan Sourdough & Cultured Butter Lab',
      description:
        'Learn fermentation timing, folding technique, and hearth baking from scratch—leave with your own active starter jar and fresh boule.',
      venue: 'Banjara Artisan Kitchen, Jubilee Hills, Hyderabad',
      category: 'Workshop',
      startsAt: days(17, 10),
      priceMinor: 109900,
      currencyCode: 'INR',
      seatsAvailable: 5,
      createdByUserId: admin.id,
    },
    {
      code: 'MUSIC-CHAMBER-CHN26',
      name: 'Candlelight Chamber Strings & Piano',
      description:
        'An evening of neoclassical arrangements and film scores performed live by an eight-piece string ensemble surrounded by warm candlelight.',
      venue: 'Museum Theatre, Egmore, Chennai',
      category: 'Music',
      startsAt: days(20, 19),
      priceMinor: 159900,
      currencyCode: 'INR',
      seatsAvailable: 42,
      createdByUserId: admin.id,
    },
    {
      code: 'WORK-PHOTO-JAI26',
      name: 'Golden Hour Street Photography Walk',
      description:
        'Guided two-hour visual storytelling walk exploring composition, natural shadows, and candid portraits—all camera types welcome.',
      venue: 'Hawa Mahal Courtyard Gate, Jaipur',
      category: 'Workshop',
      startsAt: days(22, 16),
      priceMinor: 49900,
      currencyCode: 'INR',
      seatsAvailable: 18,
      createdByUserId: admin.id,
    },
    {
      code: 'TECH-CLOUD-PUN26',
      name: 'PostgreSQL Internals & High-Scale Systems',
      description:
        'Deep dive into lock-free read paths, row-level concurrency control, query plan tuning, and zero-downtime database migrations.',
      venue: 'Symbiosis Convention Hall, Viman Nagar, Pune',
      category: 'Technology',
      startsAt: days(25, 10),
      priceMinor: 169900,
      currencyCode: 'INR',
      seatsAvailable: 75,
      createdByUserId: admin.id,
    },
    {
      code: 'ART-THEATRE-BLR26',
      name: 'Small Stories Live: Theatre & Storytelling',
      description:
        'Six original ten-minute stage monologues accompanied by live acoustic cello in an intimate black-box theatre setting.',
      venue: 'Ranga Shankara Theatre, JP Nagar, Bengaluru',
      category: 'Art & Culture',
      startsAt: days(28, 19),
      priceMinor: 69900,
      currencyCode: 'INR',
      seatsAvailable: 0,
      createdByUserId: admin.id,
    },
    {
      code: 'MUSIC-ELECTRO-GOA26',
      name: 'Dusk Courtyard Electronic & Brass Live',
      description:
        'Outdoor palm-courtyard sunset session blending analog synths with live saxophone and trumpet under warm festival string lights.',
      venue: 'Artjuna Heritage Lawns, Anjuna, Goa',
      category: 'Music',
      startsAt: days(32, 18),
      priceMinor: 199900,
      currencyCode: 'INR',
      seatsAvailable: 110,
      createdByUserId: admin.id,
    },
  ];

  const persistedEvents: Array<{
    id: string;
    code: string;
    name: string;
    priceMinor: number;
    currencyCode: string;
  }> = [];

  for (const ev of sampleEvents) {
      await prisma.event.upsert({
        where: { code: ev.code },
        update: {
          name: ev.name,
          description: ev.description,
          venue: ev.venue,
          category: ev.category,
          startsAt: ev.startsAt,
          priceMinor: ev.priceMinor,
          currencyCode: ev.currencyCode,
          seatsAvailable: ev.seatsAvailable,
        },
        create: ev,
      });
    const saved = await prisma.event.findUniqueOrThrow({ where: { code: ev.code } });
    persistedEvents.push(saved);
  }

  // Seed Ticket Categories (M12) on Jazz Night & AI Summit if not created yet
  if (persistedEvents.length >= 8) {
    const aiEvent = persistedEvents[0]!;
    const jazzEvent = persistedEvents[1]!;
    const chamberEvent = persistedEvents[7]!;

    const existingJazzCats = await prisma.ticketCategory.count({
      where: { eventId: jazzEvent.id },
    });
    if (existingJazzCats === 0) {
      await prisma.ticketCategory.createMany({
        data: [
          {
            eventId: jazzEvent.id,
            name: 'VIP Lounge Table',
            description: 'Front-stage candlelit table with welcome drink',
            priceMinor: 199900,
            currencyCode: 'INR',
            capacity: 4,
            seatsAvailable: 2,
          },
          {
            eventId: jazzEvent.id,
            name: 'Main Courtyard',
            description: 'Acoustic courtyard seating near the quartet',
            priceMinor: 119900,
            currencyCode: 'INR',
            capacity: 6,
            seatsAvailable: 6,
          },
        ],
      });
    }

    const existingAiCats = await prisma.ticketCategory.count({
      where: { eventId: aiEvent.id },
    });
    if (existingAiCats === 0) {
      await prisma.ticketCategory.createMany({
        data: [
          {
            eventId: aiEvent.id,
            name: 'Full Builder Pass',
            description: 'All talks, live demos, lunch, and workshop track',
            priceMinor: 149900,
            currencyCode: 'INR',
            capacity: 74,
            seatsAvailable: 74,
          },
          {
            eventId: aiEvent.id,
            name: 'Indie & Student Pass',
            description: 'Main stage auditorium seating for students & solo builders',
            priceMinor: 79900,
            currencyCode: 'INR',
            capacity: 20,
            seatsAvailable: 20,
          },
        ],
      });
    }

    // Seed assigned seat map (Rows A-C, 6 seats per row = 18 seats) for Chamber Strings
    const existingSeats = await prisma.eventSeat.count({
      where: { eventId: chamberEvent.id },
    });
    if (existingSeats === 0) {
      const seatRows: Array<{
        eventId: string;
        section: string;
        rowLabel: string;
        seatNumber: number;
        seatCode: string;
        status: 'AVAILABLE' | 'BOOKED';
      }> = [];
      for (const rowLabel of ['A', 'B', 'C']) {
        for (let num = 1; num <= 6; num += 1) {
          seatRows.push({
            eventId: chamberEvent.id,
            section: 'Main Hall',
            rowLabel,
            seatNumber: num,
            seatCode: `${rowLabel}${num}`,
            status: rowLabel === 'A' && (num === 3 || num === 4) ? 'BOOKED' : 'AVAILABLE',
          });
        }
      }
      await prisma.eventSeat.createMany({ data: seatRows });
    }
  }

  // Seed sample bookings, QR passes, and notifications for the demo attendee if none exist yet
  const existingBookings = await prisma.booking.count({
    where: { userId: attendee.id },
  });

  if (existingBookings === 0 && persistedEvents.length >= 5) {
    const jazzEvent = persistedEvents[1]!;
    const techEvent = persistedEvents[0]!;
    const artEvent = persistedEvents[4]!;

    const confirmedBooking = await prisma.booking.create({
      data: {
        referenceCode: 'EH-8K4M2P',
        userId: attendee.id,
        eventId: jazzEvent.id,
        categoryName: 'VIP Lounge Table',
        tickets: 2,
        unitPriceMinor: 199900,
        totalPriceMinor: 399800,
        currencyCode: jazzEvent.currencyCode,
        status: 'CONFIRMED',
        bookedAt: new Date(now - 3_600_000),
      },
    });

    for (let i = 1; i <= 2; i += 1) {
      const ticketId = randomUUID();
      const uniqueTicketCode = `TKT-${randomBytes(5).toString('hex').toUpperCase()}`;
      const qrPayloadToken = qrService.sign({
        ticketId,
        uniqueTicketCode,
        eventId: jazzEvent.id,
      });

      await prisma.ticket.create({
        data: {
          id: ticketId,
          bookingId: confirmedBooking.id,
          eventId: jazzEvent.id,
          userId: attendee.id,
          ticketNumber: i,
          uniqueTicketCode,
          qrPayloadToken,
          ticketStatus: 'ISSUED',
          issuedAt: new Date(now - 3_600_000),
        },
      });
    }

    const reservedBooking = await prisma.booking.create({
      data: {
        referenceCode: 'EH-3N7W9Q',
        userId: attendee.id,
        eventId: techEvent.id,
        categoryName: 'Full Builder Pass',
        tickets: 1,
        unitPriceMinor: techEvent.priceMinor,
        totalPriceMinor: techEvent.priceMinor,
        currencyCode: techEvent.currencyCode,
        status: 'RESERVED',
        bookedAt: new Date(now - 120_000),
        expiresAt: new Date(now + 13 * 60_000),
      },
    });

    await prisma.booking.create({
      data: {
        referenceCode: 'EH-5V2R6J',
        userId: attendee.id,
        eventId: artEvent.id,
        tickets: 1,
        unitPriceMinor: artEvent.priceMinor,
        totalPriceMinor: artEvent.priceMinor,
        currencyCode: artEvent.currencyCode,
        status: 'CANCELLED',
        bookedAt: new Date(now - 86_400_000),
        cancelledAt: new Date(now - 43_200_000),
      },
    });

    await prisma.notification.createMany({
      data: [
        {
          userId: attendee.id,
          eventType: 'booking.confirmed',
          channel: 'EMAIL',
          recipient: attendee.email,
          subject: 'Your passes for Moonlight Jazz & Vinyl Listening Night are ready',
          body: `Hi ${attendee.name}, your booking #EH-8K4M2P for 2 ticket(s) is confirmed. Show your QR pass at Royal Opera House, Mumbai.`,
          status: 'SENT',
          deduplicationKey: `seed:${confirmedBooking.id}:confirmed`,
          sentAt: new Date(now - 3_590_000),
        },
        {
          userId: attendee.id,
          eventType: 'booking.reserved',
          channel: 'EMAIL',
          recipient: attendee.email,
          subject: '15-minute seat hold started for AI Builders Summit',
          body: `Hi ${attendee.name}, we are holding 1 seat (#EH-3N7W9Q) for ${techEvent.name}. Finish payment in My Bookings before your timer ends.`,
          status: 'SENT',
          deduplicationKey: `seed:${reservedBooking.id}:reserved`,
          sentAt: new Date(now - 115_000),
        },
      ],
    });
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
