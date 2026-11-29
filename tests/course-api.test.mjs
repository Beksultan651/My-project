import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { FinancePostgres } from "../lib/finance-postgres.ts";
import { createPrisma } from "../lib/prisma.ts";

test("course publication, grading, and owner-scoped progress", async () => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const origin = new URL(process.env.TEST_APP_ORIGIN);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(origin.hostname, "127.0.0.1");
  const db = createPrisma(url.toString());
  const store = new FinancePostgres(db);
  const ids = [];
  const slug = "qa-" + randomUUID();
  const translated = { kk: "Тест", ru: "Тест", en: "Test" };
  async function user() {
    const item = await store.register("qa-" + randomUUID(), randomUUID());
    ids.push(item.id);
    return { ...item, token: await store.createSession(item.id) };
  }
  async function call(token, method = "GET", path = "", body) {
    const response = await fetch(origin.origin + "/api/course" + path, {
      method, headers: { origin: origin.origin, cookie: token ? "qarjy_account=" + token : "", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  try {
    const first = await user();
    const second = await user();
    await db.track.create({ data: { id: slug, slug, title: translated, published: true } });
    await db.courseModule.create({ data: { id: slug, title: translated, trackId: slug } });
    await db.lesson.create({ data: { id: slug, slug, moduleId: slug, title: translated,
      contentKk: "Тест", contentRu: "Тест", contentEn: "Test", published: true } });
    await db.quiz.create({ data: { lessonId: slug } });
    await db.quizQuestion.create({ data: { id: slug, quizId: slug, prompt: translated,
      choices: { kk: ["Дұрыс", "Қате"], ru: ["Да", "Нет"], en: ["Yes", "No"] },
      correct: 0, explanation: translated } });
    assert.equal((await call(null)).status, 401);
    const detail = await call(first.token, "GET", "?lesson=" + slug);
    assert.equal(detail.status, 200);
    assert.equal("correct" in detail.body.lesson.quiz.questions[0], false);
    const wrong = await call(first.token, "POST", "", { slug, answers: [1] });
    assert.equal(wrong.status, 200);
    assert.equal(wrong.body.score, 0);
    assert.equal(await db.lessonProgress.count({ where: { userId: first.id, lessonId: slug } }), 0);
    assert.equal((await call(first.token, "POST", "", { slug, answers: [0], userId: second.id })).status, 400);
    const passed = await call(first.token, "POST", "", { slug, answers: [0] });
    assert.equal(passed.status, 200);
    assert.equal(passed.body.score, 100);
    assert.equal(await db.lessonProgress.count({ where: { userId: first.id, lessonId: slug } }), 1);
    assert.equal(await db.lessonProgress.count({ where: { userId: second.id, lessonId: slug } }), 0);
    await db.lesson.update({ where: { id: slug }, data: { published: false } });
    assert.equal((await call(first.token, "GET", "?lesson=" + slug)).status, 404);
    assert.equal((await call(first.token, "POST", "", { slug, answers: [0] })).status, 404);
  } finally {
    await db.lessonProgress.deleteMany({ where: { lessonId: slug } });
    await db.quizQuestion.deleteMany({ where: { quizId: slug } });
    await db.quiz.deleteMany({ where: { lessonId: slug } });
    await db.lesson.deleteMany({ where: { id: slug } });
    await db.courseModule.deleteMany({ where: { id: slug } });
    await db.track.deleteMany({ where: { id: slug } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
