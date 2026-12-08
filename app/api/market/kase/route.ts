import { getToken, json, sameOrigin } from "@/lib/finance-http";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { allowCatalogRequest, normalizeCatalogQuery, searchKase, storeKaseInstrument } from "@/lib/kase-catalog";
import { getPrisma } from "@/lib/prisma";

export async function GET(request: Request) {
  if (request.headers.has("origin") && !sameOrigin(request)) return json({}, 403);
  const params = new URL(request.url).searchParams;
  const query = normalizeCatalogQuery(params.get("q") ?? "");
  const locale = params.get("lang") ?? "kk";
  const kind = params.get("kind") || undefined;
  if (!query || (locale !== "kk" && locale !== "ru" && locale !== "en") ||
      (kind !== undefined && kind !== "STOCK" && kind !== "BOND")) return json({ items: [] }, 400);
  try {
    const viewer = await getFinanceAccountDb().session(getToken(request));
    if (!viewer) return json({}, 401);
    if (!allowCatalogRequest(viewer.id)) return json({ items: [] }, 429);
    const result = await searchKase(query, kind);
    if (result.mode === "live" && result.items.length) {
      await getPrisma().$transaction(async tx => {
        for (const instrument of result.items) await storeKaseInstrument(tx, instrument);
      }, { timeout: 15000 });
    }
    return json({ mode: result.mode, items: result.items.map(({ ticker, names, kind, isin }) => ({
      ticker, name: names[locale], kind, isin,
    })) });
  } catch {
    return json({ items: [] }, 503);
  }
}
