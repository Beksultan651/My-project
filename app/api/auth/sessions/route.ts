import { randomBytes, timingSafeEqual } from "node:crypto";
import { SESSION_SECONDS, derive, tokenHash } from "@/lib/finance-credentials";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { allowAttempt, getToken, json, readJson, sameOrigin, sessionCookie } from "@/lib/finance-http";
import { getPrisma } from "@/lib/prisma";

const passwordField = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 12 && value.length <= 128;

async function handle(request: Request) {
  const method = request.method;
  if ((method !== "GET" || request.headers.has("origin")) && !sameOrigin(request)) return json({}, 403);
  const token = getToken(request);
  if (!token) return json({}, 401);
  const viewer = await getFinanceAccountDb().session(token);
  if (!viewer) return json({}, 401);
  const hash = tokenHash(token);
  const db = getPrisma();

  if (method === "GET") {
    const sessions = await db.session.findMany({
      where: { userId: viewer.id, expires: { gt: BigInt(Date.now()) } },
      select: { tokenHash: true, expires: true },
      orderBy: { expires: "desc" },
      take: 100,
    });
    return json({ items: sessions.map((session) => ({
      current: session.tokenHash === hash,
      expiresAt: new Date(Number(session.expires)).toISOString(),
    })) });
  }

  if (method === "DELETE") {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${viewer.id} FOR UPDATE`;
      await tx.session.deleteMany({ where: { userId: viewer.id } });
    });
    return json({}, 200, sessionCookie(request));
  }

  const payload = await readJson(request, 2048);
  if (!payload || Object.keys(payload).length !== 2 ||
      !passwordField(payload.currentPassword) || !passwordField(payload.newPassword) ||
      payload.currentPassword === payload.newPassword) return json({ error: "authFields" }, 400);
  if (!allowAttempt("password-change:" + viewer.id, 5)) return json({ error: "authRate" }, 429);
  const existing = await db.user.findUniqueOrThrow({
    where: { id: viewer.id }, select: { salt: true, hash: true },
  });
  const actual = await derive(payload.currentPassword, existing.salt);
  const expected = Buffer.from(existing.hash, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return json({ error: "authInvalid" }, 403);

  const salt = randomBytes(16).toString("hex");
  const digest = (await derive(payload.newPassword, salt)).toString("hex");
  const next = randomBytes(32).toString("base64url");
  const changed = await db.$transaction(async (tx) => {
    // The account row serializes session creation, password changes and global sign-out.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${viewer.id} AND status = 'ACTIVE' FOR UPDATE
    `;
    if (!locked.length) return false;
    const current = await tx.$queryRaw<{ userId: string }[]>`
      SELECT "userId" FROM sessions
      WHERE "tokenHash" = ${hash} AND "userId" = ${viewer.id} AND expires > ${BigInt(Date.now())}
      FOR UPDATE
    `;
    if (!current.length) return false;
    const updated = await tx.user.updateMany({
      where: { id: viewer.id, salt: existing.salt, hash: existing.hash },
      data: { salt, hash: digest },
    });
    if (!updated.count) return false;
    await tx.session.deleteMany({ where: { userId: viewer.id } });
    await tx.session.create({
      data: { userId: viewer.id, tokenHash: tokenHash(next), expires: BigInt(Date.now() + SESSION_SECONDS * 1000) },
    });
    return true;
  });
  return changed ? json({}, 200, sessionCookie(request, next)) : json({ error: "recordChanged" }, 409);
}

async function endpoint(request: Request) {
  try {
    return await handle(request);
  } catch {
    return json({ error: "serverUnavailable" }, 503);
  }
}

export { endpoint as GET, endpoint as PATCH, endpoint as DELETE };
