# Split-Bill Receipt Scanner

A web app that reads a photo of a restaurant bill and works out exactly what each friend owes, including GST, service charge and discounts.

**Status:** in progress. Scanning, item assignment and bill splitting work. UPI payment links are next.

## Why I built it

One person pays for the meal, and then everyone has to work out who owes what. Splitting equally isn't fair when people order different things, and adding tax makes it harder.

## How it works

1. **Scan:** take a photo of the receipt, and Gemini reads the items, taxes and total.
2. **Review:** fix anything the AI misread. The app checks that the numbers add up.
3. **Add people:** enter who was there and who paid.
4. **Assign:** give an item to one person, share it between a few, or split it by quantity (2 of 3 drinks, for example).
5. **Totals:** see each person's share and who owes the payer.

There's also a sample receipt, so you can try it without a photo.

## Tech stack

| Part | Used for |
| --- | --- |
| Next.js 16, React, TypeScript | Pages and API |
| Tailwind CSS | Styling |
| Google Gemini API | Reading the receipt photo |
| PostgreSQL (Neon) and Prisma 7 | Storing bills, people and items |
| Zod | Checking the AI's output and user input |

## Details worth a look

- **Exact money maths.** Every amount is stored as whole paise, not decimal rupees. Leftover paise are shared out so that the totals always match the bill exactly. See [`split-engine.ts`](src/lib/split-engine.ts).
- **Fair tax.** Tax, service charge and discounts follow what each person ordered.
- **AI output is checked.** The app validates Gemini's answer and flags receipts whose numbers don't add up.
- **Privacy.** Receipt photos are sent to Gemini to be read, but the app doesn't save them.
- **Tests.** 49 unit tests cover the money, splitting and validation logic.

## Run it locally

You need Node.js 20.9 or later, a PostgreSQL database and a Gemini API key.

```bash
git clone https://github.com/Vaishnavi-Pottabathini/Split-bill-upi.git
cd Split-bill-upi
npm install
```

Create a `.env` file in the project folder:

```env
DATABASE_URL="your-postgresql-connection-string"
GEMINI_API_KEY="your-gemini-api-key"
```

Set up the database and start the app:

```bash
npm run db:migrate
npm run dev
```

Then open http://localhost:3000.

Run the tests with `npm test`.

## Roadmap

- [x] Receipt scanning and exact bill splitting
- [x] Review screen and item assignment
- [ ] UPI payment links and QR codes for each person
- [ ] Shared link so friends can pick their own items
- [ ] Final polish and deployment

## Author

Vaishnavi Pottabathini, B.Tech CSE student, Hyderabad
[Portfolio](https://vaishnavi-pottabathini.github.io/Vaishnavi_Pottabathini/) | [LinkedIn](https://www.linkedin.com/in/vaishnavi-pottabathini-6a164a328)