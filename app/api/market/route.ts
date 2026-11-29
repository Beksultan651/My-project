import { getToken, json, readJson, sameOrigin } from "@/lib/finance-http";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { getPrisma } from "@/lib/prisma";
import { DAY, dayAt, marketPrice, periodAt } from "@/lib/market-math";
import { MarketError, syncMarket } from "@/lib/market-store";
async function handle(request: Request) {
  if ((request.method !== "GET" || request.headers.has("origin")) && !sameOrigin(request)) return json({}, 403);
  const viewer = await getFinanceAccountDb().session(getToken(request));
  if (!viewer) return json({}, 401);
  const db = getPrisma(), userId = viewer.id;
  if (request.method === "GET") {
    const now = Date.now(), day = dayAt(now);
    const symbol = new URL(request.url).searchParams.get("symbol");
    if (symbol && !/^[A-Z0-9]{2,10}$/.test(symbol)) return json({}, 400);
    const [instruments, scenarios, settings, account] = await Promise.all([
      db.instrument.findMany({ where: { enabled: true }, orderBy: { symbol: "asc" }, take: 80 }),
      db.scenario.findMany({ where: { startsAt: { lte: new Date(now) }, endsAt: { gte: new Date(now - 365 * DAY) } }, orderBy: [{ startsAt: "desc" }, { id: "asc" }], take: 200 }),
      db.simSettings.findUnique({ where: { id: 1 } }),
      db.simAccount.findUnique({ where: { userId }, include: { positions: { include: { instrument: true } }, orders: { orderBy: { createdAt: "desc" }, take: 30 }, payments: { orderBy: { period: "desc" }, take: 30 } } }),
    ]);
    const scenarioAt = (ms: number) => scenarios.find(s => s.startsAt.getTime() <= ms && s.endsAt.getTime() > ms);
    const active = scenarioAt(now), chosen = instruments.find(i => i.symbol === symbol);
    const market = instruments.map(i => ({ symbol: i.symbol, name: i.name, sector: i.sector, kind: i.kind, price: marketPrice(i, day, active), maturityMonth: i.maturityMonth, couponBps: i.couponBps }));
    const count = Math.min(day + 1, 365);
    const chart = chosen ? Array.from({ length: count }, (_, index) => { const offset = count - index - 1; const ms = now - offset * DAY; return { date: new Date(ms).toISOString().slice(0,10), value: marketPrice(chosen, day - offset, scenarioAt(ms)) }; }) : [];
    const positions = account?.positions.map(p => ({ symbol: p.symbol, quantity: p.quantity, cost: p.cost, sector: p.instrument.sector, kind: p.instrument.kind, maturityMonth: p.instrument.maturityMonth, value: marketPrice(p.instrument, day, active) * BigInt(p.quantity) })) ?? [];
    return json(JSON.parse(JSON.stringify({ market, chart, positions, cash: account?.cash ?? 0n, startingCash: account?.startingCash ?? 0n, orders: account?.orders ?? [], payments: account?.payments ?? [], feeBps: settings?.feeBps ?? 25, day, period: periodAt(day) }, (_, value) => typeof value === "bigint" ? value.toString() : value)));
  }
  const body = await readJson(request, 4096);
  if (!body) return json({}, 400);
  if (body.action === "sync" && Object.keys(body).length === 1) { await db.$transaction(tx => syncMarket(tx, userId)); return json({}); }
  const { id, symbol, isBuy, quantity } = body;
  if (Object.keys(body).length !== 4 || typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id) || typeof symbol !== "string" || !/^[A-Z0-9]{2,10}$/.test(symbol) || typeof isBuy !== "boolean" || typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) return json({},400);
  await db.$transaction(tx => syncMarket(tx, userId, { id, symbol, isBuy, quantity }));
  return json({},201);
}
async function endpoint(request: Request) { try { return await handle(request); } catch(error) { return json({}, error instanceof MarketError ? error.status : 503); } }
export { endpoint as GET, endpoint as POST };
