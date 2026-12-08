import nextEnv from "@next/env";
import { catalog } from "../lib/course-catalog.ts";
import { getPrisma } from "../lib/prisma.ts";

nextEnv.loadEnvConfig(process.cwd());
const db = getPrisma();
let phase = "tracks";
try {
  for (const [position, track] of catalog.entries()) {
    const savedTrack = await db.$transaction(async tx => {
      const metadata = { title: track.title, position, isBonus: track.isBonus, published: true };
      const savedTrack = await tx.track.findUnique({ where: { id: track.slug } }) ??
        await tx.track.upsert({ where: { slug: track.slug }, create: { id: track.slug, slug: track.slug, ...metadata }, update: {} });
      const moduleId = track.slug + "-core";
      await tx.courseModule.upsert({ where: { id: moduleId },
        create: { id: moduleId, trackId: savedTrack.id, title: track.title }, update: {} });
      return savedTrack;
    }, { maxWait: 15000, timeout: 45000 });
    void savedTrack;
    const moduleId = track.slug + "-core";
    for (const [index, lesson] of track.lessons.entries()) {
      await db.$transaction(async tx => {
        const values = { moduleId, title: lesson.title, position: index, published: true,
          contentKk: lesson.text.kk, contentRu: lesson.text.ru, contentEn: lesson.text.en,
          sourceUrl: lesson.sourceUrl, lastReviewed: lesson.lastReviewed };
        if (await tx.lesson.findFirst({ where:{OR:[{id:lesson.slug},{slug:lesson.slug}]}, select:{id:true} })) return;
        const record = await tx.lesson.upsert({ where: { slug: lesson.slug },
          create: { id: lesson.slug, slug: lesson.slug, ...values }, update: {} });
        await tx.quiz.upsert({ where: { lessonId: record.id }, create: { lessonId: record.id }, update: {} });
        const id = record.id + "-q1";
        const content = { prompt: lesson.prompt, choices: lesson.choices, correct: lesson.correct, explanation: lesson.explanation };
        await tx.quizQuestion.upsert({ where: { id }, create: { id, quizId: record.id, ...content }, update: {} });
      }, { maxWait: 15000, timeout: 45000 });
    }
  }
  phase = "progress";
  await db.$executeRaw`
    INSERT INTO "LessonProgress" ("userId", "lessonId", "score")
    SELECT ledger."userId", lesson.id, 100 FROM ledgers ledger
      CROSS JOIN LATERAL unnest(ledger."completedLessons") AS completion(slug)
      JOIN LATERAL (
        SELECT id FROM "Lesson" WHERE id = completion.slug OR slug = completion.slug
        ORDER BY (id = completion.slug) DESC LIMIT 1
      ) lesson ON true
    ON CONFLICT ("userId", "lessonId") DO NOTHING
  `;
  console.log(`Seeded ${catalog.length} tracks and ${catalog.reduce((sum, track) => sum + track.lessons.length, 0)} lessons`);
} catch (error) {
  const code = error && typeof error === "object" && "code" in error && typeof error.code === "string" && /^(?:P\d{4}|[0-9A-Z]{5})$/.test(error.code) ? error.code : "unknown";
  console.error(`Content seed failed (phase=${phase}, code=${code}). No connection details are shown.`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
