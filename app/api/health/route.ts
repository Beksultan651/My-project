import { json } from "@/lib/finance-http";
import { getPrisma } from "@/lib/prisma";

let check: Promise<boolean> | undefined;
let expires = 0;

async function probe() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
      return true;
    } catch {
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  console.warn(JSON.stringify({ event: "database.health_unavailable", level: "warn", time: new Date().toISOString() }));
  return false;
}

export async function GET() {
  if (!check || Date.now() >= expires) {
    expires = Number.POSITIVE_INFINITY;
    check = probe().finally(() => { expires = Date.now() + 5000; });
  }
  const healthy = await check;
  return json({ status: healthy ? "ok" : "unavailable" }, healthy ? 200 : 503);
}
