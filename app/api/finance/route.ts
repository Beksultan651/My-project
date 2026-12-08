import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { getToken, json, readJson, sameOrigin } from "@/lib/finance-http";
import { isFinanceData } from "@/lib/finance-storage";


export async function GET(request: Request) {
  if (request.headers.has("origin") && !sameOrigin(request)) return json({ error: "forbiddenOrigin" }, 403);
  try {
    const store = getFinanceAccountDb();
    const user = await store.session(getToken(request));
    if (!user) return json({ error: "unauthenticated" }, 401);
    const record = await store.read(user.id);
    if (record.version !== 0 && !isFinanceData(record.data)) return json({ error: "serverUnavailable" }, 500);
    return json({ user, ...record });
  } catch {
    return json({ error: "serverUnavailable" }, 500);
  }
}

export async function PUT(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbiddenOrigin" }, 403);
  try {
    const store = getFinanceAccountDb();
    const user = await store.session(getToken(request));
    if (!user) return json({ error: "unauthenticated" }, 401);
    const body = await readJson(request, 6 * 1024 * 1024);
    const version = body?.version;
    if (!body || typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
      return json({ error: "formInvalid" }, 400);
    }
    const keys = ["data", "userId", "version"];
    if (Object.keys(body).some((key) => !keys.includes(key))) return json({ error: "formInvalid" }, 400);
    if (body.userId !== user.id) return json({ error: "recordChanged" }, 409);

    if (!isFinanceData(body.data)) return json({ error: "formInvalid" }, 400);
    if (!await store.save(user.id, version, body.data)) return json({ error: "recordChanged" }, 409);
    return json({ version: version + 1 });
  } catch {
    return json({ error: "storageSave" }, 500);
  }
}
