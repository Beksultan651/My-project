import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { FinancePostgres } from "../../lib/finance-postgres.ts";
import { invitationDigest } from "../../lib/invitations.ts";
import { createPrisma } from "../../lib/prisma.ts";

const database = new URL(process.env.TEST_DATABASE_URL);
const origin = new URL(process.env.TEST_APP_ORIGIN);
if (database.hostname !== "127.0.0.1" || origin.hostname !== "127.0.0.1") {
  throw new Error("Browser fixtures require a local test database and application.");
}

const mode = process.argv[2];
const data = JSON.parse(readFileSync(0, "utf8"));
const db = createPrisma(database.toString());
const store = new FinancePostgres(db);
try {
  if (mode === "setup") {
    const admin = await store.register("qa-" + randomUUID(), randomUUID());
    await db.$transaction([
      db.user.update({ where: { id: admin.id }, data: { isAdmin: true } }),
      db.invitation.create({ data: {
        id: randomUUID(), creatorId: admin.id, digest: invitationDigest(data.code),
        expiresAt: new Date(Date.now() + 3_600_000),
      } }),
    ]);
    console.log(JSON.stringify({ adminId: admin.id }));
  } else if (mode === "approve") {
    const user = await db.user.findUniqueOrThrow({ where: { username: data.username }, select: { id: true, status: true } });
    if (user.status !== "PENDING") throw new Error("Registration was not pending.");
    const token = await store.createSession(data.adminId);
    const response = await fetch(new URL("/api/admin/accounts", origin), {
      method: "PATCH", headers: {
        origin: origin.origin, cookie: "qarjy_account=" + token, "content-type": "application/json",
      },
      body: JSON.stringify({ id: user.id, status: "ACTIVE" }),
    });
    console.log(JSON.stringify({ status: response.status }));
  } else if (mode === "cleanup") {
    const user = await db.user.findUnique({ where: { username: data.username }, select: { id: true } });
    await db.adminEvent.deleteMany({ where: { actor: data.adminId } });
    await db.invitation.deleteMany({ where: { creatorId: data.adminId } });
    await db.user.deleteMany({ where: { id: { in: [data.adminId, ...(user ? [user.id] : [])] } } });
    console.log("{}");
  } else throw new Error("Unknown fixture operation.");
} finally {
  await db.$disconnect();
}
