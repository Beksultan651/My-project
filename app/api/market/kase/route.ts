import { NextResponse } from "next/server";

const endpoint = "https://kase.kz/api/instruments/securities";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = params.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 80) return NextResponse.json({ items: [] });
  const locale = params.get("lang");
  const language = locale === "kk" ? "kz" : locale === "ru" ? "ru" : "en";
  const url = new URL(endpoint);
  url.search = new URLSearchParams({ search: query, page: "1", per_page: "20" }).toString();

  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error("KASE catalog unavailable");
    const { results } = await response.json() as { results: Record<string, unknown>[] };
    if (!Array.isArray(results)) throw new Error("Invalid KASE response");

    const seen = new Set<string>();
    const items = results.slice(0, 20).flatMap(row => {
      const ticker = row?.code;
      if (typeof ticker !== "string" || !ticker || seen.has(ticker)) return [];
      seen.add(ticker);
      const name = row[`org_name_${language}`] || row.org_name_en;
      const type = row[`fin_sec_${language}`] || row.sec_type;
      return [{ ticker, name: typeof name === "string" ? name : "", type: typeof type === "string" ? type : "",
        practice: ["share", "bond", "gsec"].includes(String(row.sec_type)) }];
    });
    return NextResponse.json({ items });
  } catch {
    return NextResponse.json({ items: [] }, { status: 502 });
  }
}
