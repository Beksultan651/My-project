import nextEnv from "@next/env";
import { getPrisma } from "../lib/prisma.ts";
import { dayAt, periodAt } from "../lib/market-math.ts";
import { kaseSnapshot, storeKaseInstrument } from "../lib/kase-catalog.ts";
nextEnv.loadEnvConfig(process.cwd());
const db = getPrisma();
const currentPeriod = periodAt(dayAt(Date.now()));
try {
  const entries = [
    { symbol: "ARQA", name: "Arqa Solar", sector: "Energy", kind: "STOCK" as const, basePrice: 400000n, seed: 15, driftBps: 6, swingBps: 110 },
    { symbol: "TULP", name: "Tulpar Learning", sector: "Education", kind: "STOCK" as const, basePrice: 215000n, seed: 64, driftBps: 3, swingBps: 150 },
    { symbol: "SAMR", name: "Samal Bond", sector: "Infrastructure", kind: "BOND" as const, basePrice: 100000n, seed: 4, driftBps: 0, swingBps: 0, couponBps: 900, yieldBps: 850, maturityMonth: currentPeriod + 24 },
    { symbol: "ALTA", name: "Altai Bond", sector: "Technology", kind: "BOND" as const, basePrice: 100000n, seed: 9, driftBps: 0, swingBps: 0, couponBps: 700, yieldBps: 750, maturityMonth: currentPeriod + 36 },
  ];
  for (const item of entries) await db.instrument.upsert({ where: { symbol: item.symbol }, create: item, update: {} });
  for (const item of kaseSnapshot) await storeKaseInstrument(db, item);
  await db.simSettings.upsert({ where: { id: 1 }, create: { id: 1, initialCash: 10000000n, feeBps: 25 }, update: {} });
  console.log(`Market catalog ready: ${entries.length} fictional instruments and ${kaseSnapshot.length} KASE entries.`);
} catch { console.error("Market seed failed. Check database and migrations."); process.exitCode = 1; }
finally { await db.$disconnect(); }
