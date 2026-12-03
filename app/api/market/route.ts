import { createHash } from "node:crypto";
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
      db.instrument.findMany({ where: { enabled: true, sector: { not: "KASE simulation" } }, orderBy: { symbol: "asc" }, take: 80 }),
      db.scenario.findMany({ where: { startsAt: { lte: new Date(now) }, endsAt: { gte: new Date(now - 365 * DAY) } }, orderBy: [{ startsAt: "desc" }, { id: "asc" }], take: 200 }),
      db.simSettings.findUnique({ where: { id: 1 } }),
      db.simAccount.findUnique({ where: { userId }, include: { positions: { include: { instrument: true } }, orders: { orderBy: { createdAt: "desc" }, take: 30 }, payments: { orderBy: { period: "desc" }, take: 30 } } }),
    ]);
    const scenarioAt = (ms: number) => scenarios.find(s => s.startsAt.getTime() <= ms && s.endsAt.getTime() > ms);
    const included = new Map(instruments.map(item => [item.symbol, item]));
    for (const position of account?.positions ?? []) {
      if (position.instrument.enabled) included.set(position.symbol, position.instrument);
    }
    if (symbol && !included.has(symbol)) {
      const selected = await db.instrument.findUnique({ where: { symbol, enabled: true } });
      if (selected) included.set(symbol, selected);
    }
    const active = scenarioAt(now), chosen = symbol ? included.get(symbol) : undefined;
    const market = [...included.values()].map(i => ({ symbol: i.symbol, name: i.name, sector: i.sector, kind: i.kind, price: marketPrice(i, day, active), maturityMonth: i.maturityMonth, couponBps: i.couponBps }));
    const count = Math.min(day + 1, 365);
    const chart = chosen ? Array.from({ length: count }, (_, index) => { const offset = count - index - 1; const ms = now - offset * DAY; return { date: new Date(ms).toISOString().slice(0,10), value: marketPrice(chosen, day - offset, scenarioAt(ms)) }; }) : [];
    const positions = account?.positions.map(p => ({ symbol: p.symbol, quantity: p.quantity, cost: p.cost, sector: p.instrument.sector, kind: p.instrument.kind, maturityMonth: p.instrument.maturityMonth, value: marketPrice(p.instrument, day, active) * BigInt(p.quantity) })) ?? [];
    return json(JSON.parse(JSON.stringify({ market, chart, positions, cash: account?.cash ?? 0n, startingCash: account?.startingCash ?? 0n, orders: account?.orders ?? [], payments: account?.payments ?? [], feeBps: settings?.feeBps ?? 25, day, period: periodAt(day) }, (_, value) => typeof value === "bigint" ? value.toString() : value)));
  }
  const body = await readJson(request, 4096);
  if (!body) return json({}, 400);
  if (body.action === "sync" && Object.keys(body).length === 1) { await db.$transaction(tx => syncMarket(tx, userId)); return json({}); }
  if (body.action === "practice" && Object.keys(body).length === 2) {
    if (typeof body.ticker !== "string" || !/^[a-z0-9_.-]{2,24}$/i.test(body.ticker)) return json({},400);
    const url = new URL("https://kase.kz/api/instruments/securities");
    url.search = new URLSearchParams({ search: body.ticker, page: "1", per_page: "20" }).toString();
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return json({},503);
    const result = await response.json() as { results?: { code?: string; sec_type?: string }[] };
    const ticker = body.ticker.toUpperCase();
    const security = result.results?.find(item => item.code?.toUpperCase() === ticker);
    const kind = security?.sec_type === "share" ? "STOCK" : ["bond", "gsec"].includes(security?.sec_type ?? "") ? "BOND" : null;
    if (!kind) return json({},404);
    const digest = createHash("sha256").update(ticker).digest("hex").toUpperCase();
    const symbol = "V" + digest.slice(0, 9);
    const instrument = await db.instrument.upsert({
      where: { symbol },
      update: {},
      create: {
        symbol, name: ticker, sector: "KASE simulation", kind,
        basePrice: 100_000n, seed: parseInt(digest.slice(0, 7), 16),
        driftBps: 0, swingBps: kind === "STOCK" ? 100 : 0,
        ...(kind === "BOND" ? { couponBps: 600, yieldBps: 650, maturityMonth: periodAt(dayAt(Date.now())) + 36 } : {}),
      },
    });
    if (!instrument.enabled || instrument.sector !== "KASE simulation" || instrument.name !== ticker) return json({},409);
    return json({ symbol });
  }
  const { id, symbol, isBuy, quantity } = body;
  if (Object.keys(body).length !== 4 || typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id) || typeof symbol !== "string" || !/^[A-Z0-9]{2,10}$/.test(symbol) || typeof isBuy !== "boolean" || typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) return json({},400);
  await db.$transaction(tx => syncMarket(tx, userId, { id, symbol, isBuy, quantity }));
  return json({},201);
}
async function endpoint(request: Request) { try { return await handle(request); } catch(error) { return json({}, error instanceof MarketError ? error.status : 503); } }
export { endpoint as GET, endpoint as POST };
