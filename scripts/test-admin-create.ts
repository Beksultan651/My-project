import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createPrisma } from "../lib/prisma.ts";

const url = process.env.TEST_DATABASE_URL;
if (!url || new URL(url).hostname !== "127.0.0.1") throw new Error("An isolated local test database is required");
const run = (password: string) => spawnSync(process.execPath, ["scripts/create-admin.ts", "testadmin"], {
  input: password + "\n", encoding: "utf8", env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url }, timeout: 30000,
});
const strong = randomUUID() + randomUUID();
const first = run(strong);
if (first.status !== 0 || !first.stdout.includes("Admin created") || first.stdout.includes(strong)) throw new Error("Admin creation failed");
const second = run(randomUUID() + randomUUID());
if (second.status !== 0 || !second.stdout.includes("Admin already exists")) throw new Error("Repeat admin setup failed");
const db = createPrisma(url);
try {
  const created = await db.user.findUniqueOrThrow({ where: { username: "testadmin" }, select: { role: true, isAdmin: true } });
  if (created.role !== "ADMIN" || !created.isAdmin) throw new Error("Admin role mismatch");
  await db.user.delete({ where: { username: "testadmin" } });
  console.log("admin:create hidden stdin, role and duplicate guard passed");
} finally { await db.$disconnect(); }
