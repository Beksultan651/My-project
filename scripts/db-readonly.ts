import nextEnv from "@next/env";
import type { Prisma } from "../lib/generated/prisma/client.ts";
import { createPrisma } from "../lib/prisma.ts";

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL орнатылмаған.");

export const database = createPrisma(databaseUrl);
export const databaseSchema = new URL(databaseUrl).searchParams.get("schema") ?? "public";
export type ReadOnlyTransaction = Prisma.TransactionClient;

export function readOnly<T>(operation: (tx: ReadOnlyTransaction) => Promise<T>) {
  return database.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    return operation(tx);
  }, { isolationLevel: "RepeatableRead", maxWait: 25_000, timeout: 60_000 });
}

export function formatTenge(minorUnits: bigint | number | string, currency = "KZT") {
  const value = BigInt(minorUnits);
  const sign = value < 0n ? "−" : "";
  const absolute = value < 0n ? -value : value;
  const whole = new Intl.NumberFormat("kk-KZ", { maximumFractionDigits: 0 }).format(absolute / 100n);
  const fraction = String(absolute % 100n).padStart(2, "0");
  return `${sign}${whole}${fraction === "00" ? "" : `,${fraction}`} ${currency === "KZT" ? "₸" : currency}`;
}
