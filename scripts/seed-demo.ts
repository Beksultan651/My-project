import { randomBytes } from "node:crypto";
import nextEnv from "@next/env";
import { getPrisma } from "../lib/prisma.ts";
import { seedStudySamples } from "../lib/study-samples.ts";
import { newFinance } from "../lib/finance-storage.ts";
import { writeLedgerRows } from "../lib/finance-postgres.ts";
import { contributionTransactionId, savingsCategoryId, savingsCategoryName } from "../lib/finance-records.ts";
import { feeFor, dayAt, marketPrice } from "../lib/market-math.ts";

nextEnv.loadEnvConfig(process.cwd());
const targetHost = URL.canParse(process.env.DATABASE_URL ?? "") ? new URL(process.env.DATABASE_URL!).hostname : "";
const local = ["127.0.0.1", "[::1]", "localhost"].includes(targetHost);
if ((process.env.NODE_ENV === "production" || !local) && process.env.ALLOW_DEMO_SEED !== "true") {
  throw new Error("Demo seed disabled in production");
}
const db = getPrisma();
const names = ["Айша Сәрсен", "Данияр Есен", "Аружан Алмас", "Алихан Ораз", "Мария Волкова", "София Белова", "Илья Соколов", "Maya Harper", "Leo Morgan", "Nora Ellis"];

function sampleLedger(index: number) {
  const date = new Date(Date.UTC(2026, 10, 1 + index % 28)).toISOString();
  const fields = { createdAt: date, updatedAt: date };
  const ledger = newFinance(date);
  const accounts = ledger.accounts;
  accounts.push(...Array.from({ length: 9 }, (_, row) => ({
    id: `sample-account-${row + 1}`, name: `Үлгі шот ${row + 1}`, type: "savings" as const,
    currency: "KZT" as const, initialBalance: 500_000, createdAt: date,
  })));
  accounts[0].initialBalance = 500_000;
  ledger.categories.push({ id: savingsCategoryId, name: savingsCategoryName, type: "expense" });
  for (const [position, account] of accounts.entries()) {
    const id = `sample-goal-${position + 1}`, amount = 20_000 + position * 2500;
    ledger.goals.push({ ...fields, id, name: `Үлгі мақсат ${position + 1}`, deadline: "", targetAmount: 400_000, savedAmount: amount });
    ledger.transactions.push({ ...fields, id: contributionTransactionId(id, `sample-${position + 1}`),
      accountId: account.id, categoryId: savingsCategoryId, type: "expense", amount, description: `Үлгі жарна ${position + 1}`, date: date.slice(0, 10) });
    ledger.transactions.push({ ...fields, id: `sample-expense-${position + 1}`, accountId: account.id, categoryId: "education",
      type: "expense", amount: 5000 + position * 1000, description: `Үлгі шығын ${position + 1}`, date: date.slice(0, 10) });
  }
  return ledger;
}
try {
  const lessons = await db.lesson.findMany({ where: { published: true }, select: { id: true }, orderBy: { id: "asc" } });
  if (!lessons.length) throw new Error("Run seed:content first");
  const admin = await db.user.findFirst({ where: { role: "ADMIN", status: "ACTIVE", isDemo: false }, orderBy: { createdAt: "asc" }, select: { id: true } });
  const instrument = await db.instrument.findFirst({ where: { kind: "STOCK", enabled: true, sector: { not: "KASE simulation" } }, orderBy: { symbol: "asc" } });
  const settings = await db.simSettings.findUnique({ where: { id: 1 } });
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(17736, 2)`;
    for (let index = 0; index < 40; index++) {
      const id = "demo-student-" + String(index + 1).padStart(3, "0");
      const username = "demo.student." + String(index + 1).padStart(3, "0");
      const existing = await tx.user.findMany({ where: { OR: [{ id }, { username }] }, select: { id: true, username: true, role: true, isDemo: true } });
      if (existing.some(user => user.id !== id || user.username !== username || !user.isDemo || user.role !== "STUDENT")) throw new Error("Demo identifiers already used");
      if (!existing.length) await tx.user.create({ data: {
        id, username, fullName: names[index % names.length] + " Demo " + (index + 1),
        email: username + "@example.invalid", isDemo: true, role: "STUDENT", status: "ACTIVE",
        salt: randomBytes(16).toString("hex"), hash: randomBytes(64).toString("hex"),
        createdAt: new Date(Date.UTC(2026, 0, 1 + index)), lastSeenAt: new Date(Date.UTC(2026, 10, 20 + index % 7)),
      } });
      const addedLedger = await tx.ledger.createMany({ data: { userId: id, revision: 1, theme: "light", completedLessons: [] }, skipDuplicates: true });
      if (addedLedger.count) await writeLedgerRows(tx, id, sampleLedger(index));
      const count = index % (lessons.length + 1);
      await tx.lessonProgress.createMany({
        data: lessons.slice(0, count).map(lesson => ({ userId: id, lessonId: lesson.id, score: 100, completedAt: new Date(Date.UTC(2026, 10, 1 + index % 28)) })),
        skipDuplicates: true,
      });
      if (admin) await tx.learningTask.createMany({
        data: { id: "demo-assignment-" + id, adminId: admin.id, assigneeId: id,
          body: "DEMO · Күнделікті бюджет жоспарын қарап шығыңыз", completed: index % 3 === 0 },
        skipDuplicates: true,
      });
      const createdAt = new Date(Date.UTC(2026, 10, 1 + index % 28));
      const price = instrument ? marketPrice(instrument, dayAt(createdAt.getTime())) : 0n;
      const fee = feeFor(price, settings?.feeBps ?? 0), cost = price + fee;
      if (instrument && settings && settings.initialCash >= cost && !await tx.simAccount.count({ where: { userId: id } })) {
        await tx.simAccount.create({ data: {
          userId: id, startingCash: settings.initialCash, cash: settings.initialCash - cost,
          positions: { create: { symbol: instrument.symbol, quantity: 1, cost, settledPeriod: 0 } },
          orders: { create: { id: `sample-buy-${index + 1}`, symbol: instrument.symbol, quantity: 1, isBuy: true, price, fee, createdAt } },
        } });
      }
    }
  }, { timeout: 120000 });
  await seedStudySamples(db);
  console.log("Demo profiles prepared: 40");
} catch(error) {
  console.error(error instanceof Error && /Demo identifiers|seed:content/.test(error.message) ? error.message : "Demo seed failed");
  process.exitCode = 1;
} finally { await db.$disconnect(); }
