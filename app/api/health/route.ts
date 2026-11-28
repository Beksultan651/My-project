import { json } from "@/lib/finance-http";
import { getPrisma } from "@/lib/prisma";

let check: Promise<boolean> | undefined;
let expires = 0;

export async function GET() {
  if (!check || Date.now() >= expires) {
    expires = Number.POSITIVE_INFINITY;
    check = Promise.resolve().then(() => getPrisma().$queryRaw`SELECT 1`)
      .then(() => true, () => false).finally(() => { expires = Date.now() + 5000; });
  }
  const healthy = await check;
  return json({ status: healthy ? "ok" : "unavailable" }, healthy ? 200 : 503);
}
