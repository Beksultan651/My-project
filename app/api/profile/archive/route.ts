import { timingSafeEqual } from "node:crypto";
import { derive, tokenHash } from "@/lib/finance-credentials";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { allowAttempt, getToken, json, readJson, sameOrigin, sessionCookie } from "@/lib/finance-http";
import { getPrisma } from "@/lib/prisma";

async function handle(request: Request) {
  if (!sameOrigin(request)) return json({}, 403);
  const token = getToken(request);
  if (!token) return json({}, 401);
  const viewer = await getFinanceAccountDb().session(token);
  if (!viewer) return json({}, 401);

  const input = await readJson(request, 2048);
  const remove = request.method === "DELETE";
  if (!input || Object.keys(input).length !== (remove ? 2 : 1) || (remove && input.confirmUsername !== viewer.username) || typeof input.password !== "string" ||
      input.password.length < 12 || input.password.length > 128) return json({ error: "authFields" }, 400);
  if (!allowAttempt("self-archive:" + viewer.id, 5)) return json({ error: "authRate" }, 429);

  const db = getPrisma();
  const account = await db.user.findUnique({
    where: { id: viewer.id },
    select: { role: true, salt: true, hash: true },
  });
  if (!account) return json({}, 401);
  if (account.role !== "STUDENT") return json({ error: "archiveAdmin" }, 403);

  const actual = await derive(input.password, account.salt);
  const expected = Buffer.from(account.hash, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return json({ error: "authInvalid" }, 403);
  }

  const archived = await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE id = ${viewer.id} AND status = 'ACTIVE' AND role = 'STUDENT' FOR UPDATE
    `;
    if (!locked.length) return false;
    const session = await tx.session.findFirst({
      where: { tokenHash: tokenHash(token), userId: viewer.id, expires: { gt: BigInt(Date.now()) } },
      select: { tokenHash: true },
    });
    if (!session) return false;
    if (remove) {
      const current = await tx.user.findFirst({ where: { id: viewer.id, salt: account.salt, hash: account.hash }, select: { id: true } });
      if (!current) return false;
      const relationships = { OR: [{ studentId: viewer.id }, { adminId: viewer.id }] };
      await tx.coachMessage.deleteMany({ where: relationships });
      await tx.virtualGrant.deleteMany({ where: relationships });
      await tx.supervision.deleteMany({ where: relationships });
      await tx.invitation.deleteMany({ where: { creatorId: viewer.id } });
      await tx.legacyClaim.deleteMany({ where: { userId: viewer.id } });
      await tx.adminEvent.deleteMany({ where: { OR: [{ actor: viewer.id }, { student: viewer.id }] } });
      await tx.user.delete({ where: { id: viewer.id } });
      return true;
    }
    const changed = await tx.user.updateMany({
      where: { id: viewer.id, role: "STUDENT", status: "ACTIVE", salt: account.salt, hash: account.hash },
      data: { status: "ARCHIVED" },
    });
    if (!changed.count) return false;
    await tx.supervision.updateMany({ where: { studentId: viewer.id, active: true }, data: { active: false } });
    await tx.session.deleteMany({ where: { userId: viewer.id } });
    await tx.adminEvent.create({
      data: { actor: viewer.id, student: viewer.id, action: "account.self_archive", reference: viewer.id },
    });
    return true;
  });
  return archived ? json({}, 200, sessionCookie(request)) : json({ error: "recordChanged" }, 409);
}

export async function POST(request: Request) {
  try { return await handle(request); } catch { return json({ error: "serverUnavailable" }, 503); }
}

export async function DELETE(request: Request) {
  try { return await handle(request); } catch { return json({ error: "serverUnavailable" }, 503); }
}
