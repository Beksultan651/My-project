import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { getPrisma } from "@/lib/prisma";
import { allowAttempt, getToken, json, readJson, sameOrigin } from "@/lib/finance-http";

async function handle(request: Request) {
  if ((request.method !== "GET" || request.headers.has("origin")) && !sameOrigin(request)) return json({}, 403);
  const viewer = await getFinanceAccountDb().session(getToken(request));
  if (!viewer) return json({}, 401);
  const db = getPrisma();
  const { role } = await db.user.findUniqueOrThrow({ where: { id: viewer.id }, select: { role: true } });
  const isAdmin = role === "ADMIN";
  if (request.method === "GET") {
    const complaints = await db.complaint.findMany({
      where: isAdmin ? {} : { userId: viewer.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, message: true, reviewed: true, createdAt: true, user: { select: { username: true } } },
    });
    return json({ isAdmin, complaints });
  }
  if (request.method === "PATCH" && !isAdmin) return json({}, 403);
  const input = await readJson(request, 10000);
  if (request.method === "PATCH") {
    if (!input || Object.keys(input).some((key) => key !== "id")) return json({}, 400);
    const id = input.id;
    if (typeof id !== "string" || !id || id.length > 100) return json({}, 400);
    return db.$transaction(async (tx) => {
      const complaint = await tx.complaint.findUnique({ where: { id }, select: { userId: true } });
      if (!complaint) return json({}, 404);
      const { count } = await tx.complaint.updateMany({ where: { id, reviewed: false }, data: { reviewed: true } });
      if (count) await tx.adminEvent.create({
        data: { actor: viewer.id, student: complaint.userId, action: "complaint.review", reference: id },
      });
      return json({});
    });
  }
  if (!input || Object.keys(input).some((key) => key !== "message")) return json({}, 400);
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (!message || message.length > 2000) return json({}, 400);
  if (!allowAttempt("complaint:" + viewer.id, 5)) return json({}, 429);
  await db.complaint.create({ data: { message, userId: viewer.id } });
  return json({}, 201);
}
async function endpoint(request: Request) {
  try {
    return await handle(request);
  } catch {
    return json({ error: "serverUnavailable" }, 503);
  }
}

export { endpoint as GET, endpoint as POST, endpoint as PATCH };
