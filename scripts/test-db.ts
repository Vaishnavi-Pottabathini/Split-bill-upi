// End-to-end database check for Stage 1. Run with:  npm run db:test
//
// It saves the sample bill to your Neon database (session, items, 3 friends,
// claims, payer), reads it back, runs the split engine on what came back, and
// then deletes everything it created. Your database is left as it was.

import "dotenv/config";
import { prisma } from "../src/lib/db";
import { formatINR } from "../src/lib/money";
import { SAMPLE_RECEIPT } from "../src/lib/sample-receipt";
import { generateSlug } from "../src/lib/slug";
import { calculateSplit } from "../src/lib/split-engine";

async function main() {
  console.log("1. Connecting to the database…");
  await prisma.$queryRaw`SELECT 1`;

  console.log("2. Saving the sample bill…");
  const r = SAMPLE_RECEIPT;
  const session = await prisma.session.create({
    data: {
      slug: generateSlug(),
      merchantName: r.merchantName,
      cgstPaise: r.cgstPaise,
      sgstPaise: r.sgstPaise,
      otherTaxPaise: r.otherTaxPaise,
      serviceChargePaise: r.serviceChargePaise,
      discountPaise: r.discountPaise,
      roundOffPaise: r.roundOffPaise,
      grandTotalPaise: r.grandTotalPaise,
      items: {
        create: r.items.map((item, position) => ({ ...item, position })),
      },
      participants: {
        create: [
          { name: "Rahul", upiId: "rahul@okicici" },
          { name: "Priya" },
          { name: "Arjun" },
        ],
      },
    },
    include: { items: { orderBy: { position: "asc" } }, participants: true },
  });

  const person = (name: string) => session.participants.find((p) => p.name === name)!.id;
  const item = (position: number) => session.items[position].id;

  await prisma.itemClaim.createMany({
    data: [
      { itemId: item(0), participantId: person("Rahul"), shares: 1 },
      { itemId: item(0), participantId: person("Arjun"), shares: 1 },
      { itemId: item(1), participantId: person("Priya"), shares: 1 },
      { itemId: item(2), participantId: person("Rahul"), shares: 1 },
      { itemId: item(2), participantId: person("Priya"), shares: 2 },
      { itemId: item(2), participantId: person("Arjun"), shares: 1 },
      { itemId: item(3), participantId: person("Rahul"), shares: 1 },
      { itemId: item(3), participantId: person("Arjun"), shares: 1 },
      { itemId: item(4), participantId: person("Rahul"), shares: 1 },
      { itemId: item(4), participantId: person("Priya"), shares: 1 },
      { itemId: item(4), participantId: person("Arjun"), shares: 1 },
      { itemId: item(5), participantId: person("Priya"), shares: 1 },
      { itemId: item(5), participantId: person("Arjun"), shares: 1 },
    ],
  });
  await prisma.session.update({ where: { id: session.id }, data: { payerId: person("Rahul") } });

  console.log("3. Reading it back…");
  const saved = await prisma.session.findUniqueOrThrow({
    where: { slug: session.slug },
    include: {
      payer: true,
      participants: { orderBy: { createdAt: "asc" } },
      items: { orderBy: { position: "asc" }, include: { claims: true } },
    },
  });

  console.log("4. Running the split engine on the saved data…");
  const result = calculateSplit({
    participantIds: saved.participants.map((p) => p.id),
    items: saved.items,
    claims: saved.items.flatMap((i) => i.claims),
    charges: saved,
    grandTotalPaise: saved.grandTotalPaise,
  });

  const nameOf = new Map(saved.participants.map((p) => [p.id, p.name]));
  console.log(`\n   ${saved.merchantName} · /bill/${saved.slug} · paid by ${saved.payer?.name}`);
  console.table(
    result.participants.map((p) => ({
      name: nameOf.get(p.participantId),
      items: formatINR(p.itemsSubtotalPaise),
      "cgst+sgst": formatINR(p.cgstPaise + p.sgstPaise),
      service: formatINR(p.serviceChargePaise),
      discount: formatINR(-p.discountPaise),
      "round off": formatINR(p.roundOffPaise),
      rounding: formatINR(p.roundingPaise),
      total: formatINR(p.totalPaise),
    })),
  );
  const sum = result.participants.reduce((acc, p) => acc + p.totalPaise, 0);
  console.log(`   Sum of shares: ${formatINR(sum)}   Grand total: ${formatINR(saved.grandTotalPaise)}`);
  if (sum !== saved.grandTotalPaise) throw new Error("Shares don't add up to the grand total!");

  console.log("\n5. Cleaning up (deleting the test bill)…");
  await prisma.session.delete({ where: { id: saved.id } });
  const leftovers = await prisma.receiptItem.count({ where: { sessionId: saved.id } });
  if (leftovers !== 0) throw new Error("Cascade delete didn't remove the items.");

  console.log("\n✅ Database, schema and split engine all work.");
}

main()
  .catch((error) => {
    console.error("\n❌ Database check failed:\n", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());