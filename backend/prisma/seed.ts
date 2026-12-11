import { PrismaClient } from '@prisma/client';
import { Argon2PasswordHasher } from '../src/modules/identity/password-hasher';

const prisma = new PrismaClient();
const hasher = new Argon2PasswordHasher();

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

  await prisma.user.upsert({
    where: { email: 'user@eventhub.local' },
    update: { passwordHash: userPasswordHash },
    create: {
      name: 'Demo Attendee',
      email: 'user@eventhub.local',
      passwordHash: userPasswordHash,
      role: 'USER',
    },
  });

  const now = Date.now();
  const days = (n: number) => new Date(now + n * 86_400_000);

  const sampleEvents = [
    {
      code: 'TECH-CONF-2027',
      name: 'Clean Architecture & TDD Summit',
      venue: 'Bengaluru International Centre',
      category: 'Technology',
      startsAt: days(14),
      priceMinor: 149900,
      currencyCode: 'INR',
      seatsAvailable: 120,
      createdByUserId: admin.id,
    },
    {
      code: 'MUSIC-JAZZ-2027',
      name: 'Moonlight Jazz & Acoustics',
      venue: 'Royal Opera House, Mumbai',
      category: 'Music',
      startsAt: days(21),
      priceMinor: 99900,
      currencyCode: 'INR',
      seatsAvailable: 60,
      createdByUserId: admin.id,
    },
    {
      code: 'WORKSHOP-PG-2027',
      name: 'PostgreSQL Concurrency Deep Dive',
      venue: 'HITEC City, Hyderabad',
      category: 'Workshop',
      startsAt: days(30),
      priceMinor: 79900,
      currencyCode: 'INR',
      seatsAvailable: 40,
      createdByUserId: admin.id,
    },
  ];

  for (const ev of sampleEvents) {
    await prisma.event.upsert({
      where: { code: ev.code },
      update: {},
      create: ev,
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
