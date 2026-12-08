import type { Prisma } from "./generated/prisma/client.ts";
import { dayAt, periodAt, marketPrice, paymentsDue, feeFor } from "./market-math.ts";
export class MarketError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Market operation declined");
    this.status = status;
  }
}
export type Order = { id: string; symbol: string; isBuy: boolean; quantity: number };

export async function syncMarket(tx: Prisma.TransactionClient, userId: string, order?: Order) {
  const settings = await tx.simSettings.findUnique({ where: { id: 1 } }) ?? { initialCash: 10_000_000n, feeBps: 25 };
  await tx.simAccount.createMany({ data: { userId, startingCash: settings.initialCash, cash: settings.initialCash }, skipDuplicates: true });
  await tx.$queryRaw`SELECT "userId" FROM "SimAccount" WHERE "userId" = ${userId} FOR UPDATE`;
  const now = new Date(), day = dayAt(now.getTime());
  const positions = await tx.simPosition.findMany({ where: { userId, instrument: { kind: "BOND" } }, include: { instrument: true } });
  for (const position of positions) {
    const payments = paymentsDue(position.instrument, position.settledPeriod, periodAt(day), position.quantity);
    for (const payment of payments) {
      const record = await tx.simPayment.createMany({ data: { ...payment, userId, symbol: position.symbol }, skipDuplicates: true });
      if (record.count) await tx.simAccount.update({ where: { userId }, data: { cash: { increment: payment.amount } } });
    }
    const last = payments.at(-1);
    if (last?.principal) await tx.simPosition.delete({ where: { userId_symbol: { userId, symbol: position.symbol } } });
    else if (last) await tx.simPosition.update({ where: { userId_symbol: { userId, symbol: position.symbol } }, data: { settledPeriod: last.period } });
  }
  if (!order) return;
  const prior = await tx.simOrder.findUnique({ where: { userId_id: { userId, id: order.id } } });
  if (prior) {
    if (prior.symbol !== order.symbol || prior.isBuy !== order.isBuy || prior.quantity !== order.quantity) throw new MarketError(409);
    return;
  }
  const instrument = await tx.instrument.findUnique({ where: { symbol: order.symbol, ...(order.isBuy ? { enabled: true } : {}) } });
  if (!instrument) throw new MarketError(404);
  const scenario = await tx.scenario.findFirst({ where: { startsAt: { lte: now }, endsAt: { gt: now } }, orderBy: [{ startsAt: "desc" }, { id: "asc" }] });
  const price = marketPrice(instrument, day, scenario ?? undefined);
  if (price <= 0n) throw new MarketError(422);
  const gross = price * BigInt(order.quantity), fee = feeFor(gross, settings.feeBps);
  const key = { userId_symbol: { userId, symbol: order.symbol } };
  const position = await tx.simPosition.findUnique({ where: key });
  let realizedPnl: bigint | undefined;
  if (order.isBuy) {
    if ((position?.quantity ?? 0) + order.quantity > 100000) throw new MarketError(422);
    const changed = await tx.simAccount.updateMany({ where: { userId, cash: { gte: gross + fee } }, data: { cash: { decrement: gross + fee } } });
    if (!changed.count) throw new MarketError(422);
    await tx.simPosition.upsert({ where: key, create: { userId, symbol: order.symbol, quantity: order.quantity, cost: gross + fee, settledPeriod: periodAt(day) }, update: { quantity: { increment: order.quantity }, cost: { increment: gross + fee } } });
  } else {
    if (!position || position.quantity < order.quantity) throw new MarketError(422);
    const saleCost = position.cost * BigInt(order.quantity) / BigInt(position.quantity);
    realizedPnl = gross - fee - saleCost;
    if (position.quantity === order.quantity) await tx.simPosition.delete({ where: key });
    else await tx.simPosition.update({ where: key, data: { quantity: { decrement: order.quantity }, cost: { decrement: saleCost } } });
    await tx.simAccount.update({ where: { userId }, data: { cash: { increment: gross - fee } } });
  }
  await tx.simOrder.create({ data: { ...order, userId, price, fee, realizedPnl, createdAt: now } });
}
