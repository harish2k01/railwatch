import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

const adapter = new PrismaPg({
  connectionString:
    process.env.DATABASE_URL ?? "postgresql://invalid:invalid@localhost:5432/invalid",
});

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    // Wait for a free connection while the scheduler or another page is busy; the default is 2 seconds.
    transactionOptions: { maxWait: 10_000 },
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
