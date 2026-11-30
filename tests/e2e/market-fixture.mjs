import { readFileSync } from "node:fs";
import { createPrisma } from "../../lib/prisma.ts";

const target = new URL(process.env.TEST_DATABASE_URL);
const origin = new URL(process.env.TEST_APP_ORIGIN);
if (target.hostname !== "127.0.0.1" || origin.hostname !== "127.0.0.1" || !/(^|[_/-])(test|ci)($|[_/-])/i.test(target.pathname)) {
  throw new Error("A dedicated local test database is required.");
}
const data = JSON.parse(readFileSync(0, "utf8"));
const userPattern = /^qa-[0-9a-f-]{36}$/;
if (!userPattern.test(data.admin) || !userPattern.test(data.learner) ||
    !/^Q[A-F0-9]{7}$/.test(data.symbol) || !/^qa-scenario-[a-f0-9-]{36}$/.test(data.scenario)) {
  throw new Error("Invalid fixture.");
}
const db = createPrisma(target.toString());
try {
  const admin = await db.user.findUnique({ where: { username: data.admin }, select: { id: true } });
  const learner = await db.user.findUnique({ where: { username: data.learner }, select: { id: true } });
  if (process.argv[2] === "admin" && admin) {
    await db.user.update({ where: { id: admin.id }, data: { role: "ADMIN", isAdmin: true } });
  } else if (process.argv[2] === "grant" && admin && learner) {
    await db.supervision.create({ data: { adminId: admin.id, studentId: learner.id, active: true } });
  } else if (process.argv[2] === "cleanup") {
    const ids = [admin?.id, learner?.id].filter(Boolean);
    await db.coachMessage.deleteMany({ where: { studentId: { in: ids } } });
    await db.virtualGrant.deleteMany({ where: { studentId: { in: ids } } });
    await db.supervision.deleteMany({ where: { OR: [{ studentId: { in: ids } }, { adminId: { in: ids } }] } });
    await db.adminEvent.deleteMany({ where: { actor: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.instrument.deleteMany({ where: { symbol: data.symbol } });
    await db.scenario.deleteMany({ where: { name: { in: [data.scenario, data.scenario + "-edited"] } } });
  } else {
    throw new Error("Unknown fixture action.");
  }
  console.log("{}");
} finally {
  await db.$disconnect();
}
