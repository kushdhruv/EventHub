import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  // Seed data for Admin and sample events will be populated in M2/M3
  // once password hashing and event domain rules are implemented.
  await prisma.$queryRaw`SELECT 1`;
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
