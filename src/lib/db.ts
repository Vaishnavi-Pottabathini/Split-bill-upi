// One shared Prisma client for the whole app (server-side only).
//
// Why the globalThis trick? In `npm run dev`, Next.js reloads modules on every
// save. Without caching the client on globalThis, each reload would open a new
// pool of database connections and Neon's free tier would run out.
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPrismaClient(): PrismaClient {
  // The app uses Neon's pooled URL when you have one; migrations use the direct one.
  const connectionString = process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Add it to the .env file in the project root.");
  }
  // Prisma 7 talks to Postgres through a "driver adapter" (here: node-postgres).
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}