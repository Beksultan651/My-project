import { randomBytes } from "node:crypto";
import nextEnv from "@next/env";
import { getPrisma } from "../lib/prisma.ts";

nextEnv.loadEnvConfig(process.cwd());
if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
  throw new Error("Demo seed disabled in production");
}
const db = getPrisma();
const names = ["Айша", "Данияр", "Аружан", "Алихан", "Мадина", "Тимур", "Жансая", "Ерасыл", "София", "Амир"];
try {
  const lessons = await db.lesson.findMany({ where: { published: true }, select: { id: true }, orderBy: { id: "asc" } });
  if (!lessons.length) throw new Error("Run seed:content first");
  const admin = await db.user.findFirst({ where: { role: "ADMIN", status: "ACTIVE", isDemo: false }, orderBy: { createdAt: "asc" }, select: { id: true } });
  const instrument = await db.instrument.findFirst({ where: { kind: "STOCK", enabled: true }, orderBy: { symbol: "asc" } });
  const settings = await db.simSettings.findUnique({ where: { id: 1 } });
  await db.$transaction(async tx => {
    for (let index = 0; index < 40; index++) {
      const id = "demo-student-" + String(index + 1).padStart(3, "0");
      const username = "demo.student." + String(index + 1).padStart(3, "0");
      const existing = await tx.user.findFirst({ where: { OR: [{ id }, { username }] }, select: { id: true, isDemo: true } });
      if (existing && (existing.id !== id || !existing.isDemo)) throw new Error("Demo identifiers already used");
      if (!existing) await tx.user.create({ data: {
        id, username, fullName: names[index % names.length] + " Demo " + (index + 1),
        email: username + "@example.invalid", isDemo: true, role: "STUDENT", status: "ACTIVE",
        salt: randomBytes(16).toString("hex"), hash: randomBytes(64).toString("hex"),
        createdAt: new Date(Date.UTC(2026, 0, 1 + index)), lastSeenAt: new Date(Date.UTC(2026, 10, 20 + index % 7)),
      } });
      const count = index % (lessons.length + 1);
      await tx.lessonProgress.createMany({
        data: lessons.slice(0, count).map(lesson => ({ userId: id, lessonId: lesson.id, score: 100 })),
        skipDuplicates: true,
      });
      if (admin) await tx.learningTask.createMany({
        data: { id: "demo-assignment-" + id, adminId: admin.id, assigneeId: id,
          body: "DEMO · Күнделікті бюджет жоспарын қарап шығыңыз", completed: index % 3 === 0 },
        skipDuplicates: true,
      });
      if (instrument && settings && settings.initialCash >= instrument.basePrice && !await tx.simAccount.count({ where: { userId: id } })) {
        await tx.simAccount.create({ data: {
          userId: id, startingCash: settings.initialCash, cash: settings.initialCash - instrument.basePrice,
          positions: { create: { symbol: instrument.symbol, quantity: 1, cost: instrument.basePrice, settledPeriod: 0 } },
        } });
      }
    }
  }, { timeout: 60000 });
  console.log("Demo profiles prepared: 40");
} catch(error) {
  console.error(error instanceof Error && /Demo identifiers|seed:content/.test(error.message) ? error.message : "Demo seed failed");
  process.exitCode = 1;
} finally { await db.$disconnect(); }
