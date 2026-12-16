# Project rules for AI coding assistants

Read this file before writing any code for this project.

## Stack (exact versions matter)
- Next.js 16 App Router, TypeScript, Tailwind CSS v4. `cacheComponents` is ON in next.config.ts,
  so route handlers must NOT export `runtime`, `dynamic`, `revalidate` or `fetchCache`.
- Prisma ORM **7** (`prisma@7.10.1`, `@prisma/client@7.10.1`) with PostgreSQL on Neon.
  - Do NOT use Prisma 8 syntax or the Prisma 8 skills. Do NOT add `url` to `schema.prisma`.
  - Generator is `prisma-client` with output `../src/generated/prisma`.
  - Import the client only via `import { prisma } from "@/lib/db"` (uses `@prisma/adapter-pg`).
  - CLI config lives in `prisma.config.ts` (loads `.env` with `dotenv/config`).
- Gemini via `@google/genai` (`ai.models.generateContent`, `responseMimeType: "application/json"`,
  `responseJsonSchema`). Model name comes from `GEMINI_MODEL` (default in src/lib/gemini.ts).
- zod v4 for validating anything that comes from the AI or the client.

## Money rule (non-negotiable)
- All money is an integer number of **paise** (`Int` in Prisma, `number` in TS). ₹349.50 = 34950.
- Convert with `rupeesToPaise()` / `formatINR()` / `paiseToDecimalString()` from `src/lib/money.ts`.
- Never do money maths with decimals. Never `Math.round(x * 100)`.
- Splitting money always goes through `src/lib/split-engine.ts` (largest-remainder allocation).
  Every split must add up to the grand total exactly.

## Where things live
- `prisma/schema.prisma`: Session, Participant, ReceiptItem, ItemClaim (`shares` = weight).
- `src/lib/receipt-schema.ts`: Gemini JSON schema, zod schema, ParsedReceipt type, API response types.
- `src/lib/receipt-validation.ts`: `validateReceipt()` (pure, usable on client and server).
- `src/lib/gemini.ts`: server-only Gemini call. `src/app/api/scan/route.ts`: POST /api/scan.
- `src/lib/compress-image.ts`: browser-only image resize. `src/components/ReceiptUploader.tsx`.
- `src/lib/sample-receipt.ts`: sample bill used by tests and the "Try sample receipt" button.

## Privacy
- Receipt images are processed in memory only. Never write them to disk, a database or storage.

## Before saying a change is done
- `npm test` (unit tests), `npx tsc --noEmit`, `npm run lint`, and `npm run db:test` if the schema changed.