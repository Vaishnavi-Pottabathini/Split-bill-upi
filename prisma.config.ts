// Prisma 7 config. The Prisma CLI (migrate, studio, generate) reads this file.
// Prisma 7 does NOT load .env by itself, so the dotenv import below is required.
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Migrations must use the DIRECT Neon connection (hostname WITHOUT "-pooler").
    // The running app uses DATABASE_URL_POOLED instead (see src/lib/db.ts).
    url: env("DATABASE_URL"),
  },
});