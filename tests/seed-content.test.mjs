import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import test from "node:test";
import { catalog } from "../lib/course-catalog.ts";
import { createPrisma } from "../lib/prisma.ts";

test("content seed preserves edited lessons and slugs across repeated runs", async () => {
  const target = new URL(process.env.TEST_DATABASE_URL);
  assert.equal(target.hostname, "127.0.0.1");
  assert.match(target.pathname, /(^|[_/-])(test|ci)($|[_/-])/i);
  const db = createPrisma(target.toString());
  const seed = promisify(execFile);
  const firstTrack = catalog[0];
  const firstLesson = firstTrack.lessons[0];
  const track = await db.track.findUniqueOrThrow({ where: { id: firstTrack.slug } });
  const lesson = await db.lesson.findUniqueOrThrow({ where: { id: firstLesson.slug } });
  const trackCount = await db.track.count();
  const lessonCount = await db.lesson.count();
  const marker = "qa-" + randomUUID();
  try {
    await db.user.create({ data: { id: marker, username: marker, salt: "", hash: "", isDemo: true,
      ledger: { create: { revision: 1, theme: "light", completedLessons: [lesson.slug] } } } });
    await db.track.update({ where: { id: track.id }, data: { slug: marker + "-track" } });
    await db.lesson.update({
      where: { id: lesson.id },
      data: { slug: marker + "-lesson", contentKk: marker },
    });
    for (let count = 0; count < 2; count++) {
      await seed(process.execPath, ["scripts/seed-content.ts"], {
        env: { ...process.env, DATABASE_URL: target.toString() },
      });
    }
    const currentTrack = await db.track.findUniqueOrThrow({ where: { id: track.id } });
    const currentLesson = await db.lesson.findUniqueOrThrow({ where: { id: lesson.id } });
    assert.equal(currentTrack.slug, marker + "-track");
    assert.equal(currentLesson.slug, marker + "-lesson");
    assert.equal(currentLesson.contentKk, marker);
    assert.equal(await db.track.count(), trackCount);
    assert.equal(await db.lesson.count(), lessonCount);
    assert.equal(await db.lessonProgress.count({ where: { userId: marker, lessonId: lesson.id, score: 100 } }), 1);
    const legacy = await db.ledger.findUniqueOrThrow({ where: { userId: marker } });
    assert.deepEqual(legacy.completedLessons, [lesson.slug]);
  } finally {
    await db.user.deleteMany({ where: { id: marker } });
    await db.lesson.update({ where: { id: lesson.id }, data: { slug: lesson.slug, contentKk: lesson.contentKk } });
    await db.track.update({ where: { id: track.id }, data: { slug: track.slug } });
    await db.$disconnect();
  }
});

