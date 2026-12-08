import { createHash } from "node:crypto";
import type { Prisma } from "./generated/prisma/client.ts";
import { dayAt, periodAt } from "./market-math.ts";
import type { Locale } from "./i18n.ts";

type Names = Record<Locale, string>;
export type KaseSecurity = {
  ticker: string;
  names: Names;
  kind: "STOCK" | "BOND";
  isin?: string;
  currency?: string;
  couponBps?: number;
  maturity?: string;
  sourceUrl: string;
  reviewed: Date;
};

export const tickerPattern = /^[A-Z0-9][A-Z0-9_.-]{1,23}$/;
const queryPattern = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'’()\-]{1,63}$/u;
const isinPattern = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const endpoint = "https://kase.kz/api/instruments/securities";
const index = "https://kase.kz/en/indexes-and-indicators/shares/kase-index";
const listed = new Date("2026-12-07T00:00:00Z");
const stocks = [
  ["AIRA", "Эйр Астана", "Эйр Астана", "Air Astana"],
  ["CCBN", "Банк ЦентрКредит", "Банк ЦентрКредит", "Bank CenterCredit"],
  ["HSBK", "Халық Банкі", "Народный Банк", "Halyk Bank"],
  ["KCEL", "Кселл", "Кселл", "Kcell"],
  ["KEGC", "KEGOC", "KEGOC", "KEGOC"],
  ["KMGZ", "ҚазМұнайГаз", "КазМунайГаз", "KazMunayGaz"],
  ["KSPI", "Kaspi.kz", "Kaspi.kz", "Kaspi.kz"],
  ["KZAP", "Қазатомөнеркәсіп", "Казатомпром", "Kazatomprom"],
  ["KZTK", "Қазақтелеком", "Казахтелеком", "Kazakhtelecom"],
  ["KZTO", "ҚазТрансОйл", "КазТрансОйл", "KazTransOil"],
];
export const kaseSnapshot: KaseSecurity[] = [
  ...stocks.map(([ticker, kk, ru, en]): KaseSecurity => ({ ticker, names: { kk, ru, en }, kind: "STOCK",
    ...(ticker === "AIRA" ? { isin: "KZ1C00004050", currency: "KZT", sourceUrl: "https://kase.kz/ru/investors/shares/AIRA" } : { sourceUrl: index }),
    reviewed: listed,
  })),
  {
    ticker: "ABK024_330", names: { kk: "Ақтөбе облысы әкімдігі", ru: "Акимат Актюбинской области", en: "Aqtobe Region Akimat" },
    kind: "BOND", isin: "KZMJ00003309", currency: "KZT", couponBps: 35, maturity: "2028-06-22",
    sourceUrl: "https://kase.kz/en/information/news/show/1579106", reviewed: listed,
  },
];

export function normalizeCatalogQuery(value: string) {
  if (value.length > 64) return null;
  const query = value.normalize("NFKC").trim().replace(/ +/g, " ");
  return queryPattern.test(query) ? query : null;
}

export function searchSnapshot(query: string, kind?: KaseSecurity["kind"]) {
  const folded = query.toLowerCase();
  return kaseSnapshot.filter(item => (!kind || item.kind === kind) &&
    [item.ticker, ...Object.values(item.names), item.isin ?? ""].some(name => name.toLowerCase().includes(folded)));
}

const cache = new Map<string, { expires: number; items: KaseSecurity[] }>();
const inFlight = new Map<string, Promise<KaseSecurity[]>>();
const requests = new Map<string, { reset: number; count: number }>();
export function allowCatalogRequest(userId: string, now = Date.now()) {
  const bucket = requests.get(userId);
  if (bucket && bucket.reset > now) return ++bucket.count <= 45;
  for (const [id, value] of requests) if (value.reset <= now) requests.delete(id);
  if (requests.size >= 2048) return false;
  requests.set(userId, { reset: now + 60000, count: 1 });
  return true;
}

function boundedText(value: unknown) {
  return typeof value === "string" && value.length <= 180 && !/[\p{Cc}\p{Cf}]/u.test(value) ? value.trim() : "";
}

function validatedRows(value: unknown) {
  if (!value || typeof value !== "object" || !("results" in value) || !Array.isArray(value.results) || value.results.length > 100) throw new Error("KASE format");
  const items = new Map<string, KaseSecurity>();
  for (const row of value.results) {
    if (!row || typeof row !== "object" || Array.isArray(row) || typeof row.code !== "string" || typeof row.sec_type !== "string") throw new Error("KASE row");
    const ticker = row.code.toUpperCase();
    const kind = row.sec_type === "share" ? "STOCK" : ["bond", "gsec"].includes(row.sec_type) ? "BOND" : null;
    if (!kind || !tickerPattern.test(ticker)) continue;
    const fallback = boundedText(row.org_name_en) || boundedText(row.org_name_ru) || boundedText(row.org_name_kz) || ticker;
    const isin = typeof row.isin === "string" && isinPattern.test(row.isin) ? row.isin : undefined;
    items.set(ticker, { ticker, kind, isin, names: {
      kk: boundedText(row.org_name_kz) || fallback, ru: boundedText(row.org_name_ru) || fallback, en: boundedText(row.org_name_en) || fallback,
    }, sourceUrl: "https://kase.kz/kz/investors/instruments/all", reviewed: new Date() });
  }
  return [...items.values()].slice(0, 20);
}

async function readResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing response body");
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0, payload = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return JSON.parse(payload + decoder.decode()) as unknown;
    length += value.length;
    if (length > 512 * 1024) {
      await reader.cancel();
      throw new Error("KASE response too large");
    }
    payload += decoder.decode(value, { stream: true });
  }
}

async function fetchCatalog(query: string) {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({ search: query, page: "1", per_page: "20" }).toString();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (url.origin !== "https://kase.kz") throw new Error("Unexpected catalog host");
      const response = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(1800) });
      if (response.ok) return validatedRows(await readResponse(response));
      await response.body?.cancel();
      if (response.status < 500) break;
    } catch { /* An unavailable catalog falls back to the bundled list. */ }
    if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error("KASE unavailable");
}

export async function searchKase(query: string, kind?: KaseSecurity["kind"]) {
  const items = searchSnapshot(query, kind);
  if (process.env.KASE_LIVE_CATALOG !== "true") return { items, mode: "snapshot" as const };
  const key = query.toLowerCase();
  const cached = cache.get(key);
  try {
    let live: KaseSecurity[];
    if (cached && cached.expires > Date.now()) live = cached.items;
    else {
      const running = inFlight.get(key);
      if (!running && inFlight.size >= 16) return { items, mode: "snapshot" as const };
      const request = running ?? fetchCatalog(query).then(result => {
        if (cache.size >= 256) cache.delete(cache.keys().next().value ?? "");
        cache.set(key, { items: result, expires: Date.now() + 300000 });
        return result;
      }).finally(() => inFlight.delete(key));
      inFlight.set(key, request);
      live = await request;
    }
    const combined = new Map(live.filter(item => !kind || item.kind === kind).map(item => [item.ticker, item]));
    for (const item of items) combined.set(item.ticker, item);
    return { items: [...combined.values()].slice(0, 20), mode: "live" as const };
  } catch {
    return { items, mode: "snapshot" as const };
  }
}

export async function storeKaseInstrument(tx: Pick<Prisma.TransactionClient, "instrument">, item: KaseSecurity) {
  const digest = createHash("sha256").update(item.ticker).digest("hex").toUpperCase();
  const symbol = "V" + digest.slice(0, 9);
  const metadata = { catalogNames: item.names, isin: item.isin, currency: item.currency, catalogCouponBps: item.couponBps,
    catalogMaturity: item.maturity, sourceUrl: item.sourceUrl, lastSyncedAt: item.reviewed };
  const existing = await tx.instrument.findUnique({ where: { symbol } });
  if (existing && (existing.source !== "KASE" || existing.ticker !== item.ticker)) throw new Error("Catalog symbol conflict");
  return tx.instrument.upsert({
    where: { ticker: item.ticker },
    update: metadata,
    create: { ...metadata, symbol, ticker: item.ticker, name: item.names.en, kind: item.kind,
      source: "KASE", sector: "KASE simulation", basePrice: 100_000n, seed: parseInt(digest.slice(0, 7), 16),
      driftBps: 0, swingBps: item.kind === "STOCK" ? 100 : 0,
      ...(item.kind === "BOND" ? { couponBps: 600, yieldBps: 650, maturityMonth: periodAt(dayAt(listed.getTime())) + 36 } : {}),
    },
  });
}
