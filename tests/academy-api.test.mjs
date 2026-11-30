import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { FinancePostgres } from "../lib/finance-postgres.ts";
import { createPrisma } from "../lib/prisma.ts";

test("academy editing requires admin and persists published lessons", async () => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const origin = new URL(process.env.TEST_APP_ORIGIN);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(origin.hostname, "127.0.0.1");
  const db = createPrisma(url.toString());
  const store = new FinancePostgres(db);
  const ids = [];
  let trackId, moduleId, lessonId, emptyModuleId;
  const slug = "qa-" + randomUUID();
  const tr = { kk: "Сынақ", ru: "Тест", en: "Test" };
  async function user(admin) {
    const item = await store.register("qa-" + randomUUID(), randomUUID());
    ids.push(item.id);
    if (admin) await db.user.update({ where: { id: item.id }, data: { role: "ADMIN", isAdmin: true } });
    return { ...item, token: await store.createSession(item.id) };
  }
  async function call(path, token, method = "GET", body, requestOrigin = origin.origin) {
    const response = await fetch(origin.origin + "/api/" + path, {
      method, headers: { origin: requestOrigin, cookie: token ? "qarjy_account=" + token : "", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  try {
    const admin = await user(true), learner = await user(false);
    const track = { kind: "track", slug, title: tr, position: 1, isBonus: false, published: false };
    assert.equal((await call("admin/academy", null)).status, 401);
    assert.equal((await call("admin/academy", learner.token)).status, 403);
    assert.equal((await call("admin/academy", learner.token, "POST", track)).status, 403);
    assert.equal((await call("admin/academy", admin.token, "POST", track, "https://other.invalid")).status, 403);
    let result = await call("admin/academy", admin.token, "POST", track);
    assert.equal(result.status, 201); trackId = result.body.id;
    result = await call("admin/academy", admin.token, "POST", { kind: "module", title: tr, position: 1, trackId });
    assert.equal(result.status, 201); moduleId = result.body.id;
    const lesson = { kind: "lesson", moduleId, slug, title: tr, position: 1, published: false,
      content: tr, sourceUrl: "", lastReviewed: "", quiz: { prompt: tr, answer: tr, distractor: tr, explanation: tr } };
    result = await call("admin/academy", admin.token, "POST", lesson);
    assert.equal(result.status, 201); lessonId = result.body.id;
    assert.equal(await db.quizQuestion.count({ where: { quizId: lessonId } }), 1);
    assert.equal((await call("course?lesson=" + slug, learner.token)).status, 404);
    assert.equal((await call("admin/academy", admin.token, "POST", { ...track, id: trackId, published: true })).status, 200);
    assert.equal((await call("admin/academy", admin.token, "POST", { ...lesson, id: lessonId, published: true })).status, 200);
    const draft = {kind:"question",lessonId,position:2,prompt:tr,explanation:tr,choices:[tr,tr,tr],correct:2};
    assert.equal((await call("admin/academy",learner.token,"PUT",draft)).status,403);
    const extra=await call("admin/academy",admin.token,"PUT",draft);
    assert.equal(extra.status,201);
    assert.equal((await call("admin/academy",admin.token,"PUT",{...draft,id:extra.body.id,correct:1})).status,200);
    assert.equal((await call("admin/academy",admin.token,"PATCH",{kind:"module",id:moduleId,published:false})).status,200);
    assert.equal((await call("course?lesson="+slug,learner.token)).status,404);
    assert.equal((await call("admin/academy",admin.token,"PATCH",{kind:"module",id:moduleId,published:true})).status,200);
    assert.equal((await call("admin/academy",admin.token,"PATCH",{kind:"quiz",id:lessonId,published:false})).status,200);
    assert.equal((await call("course?lesson="+slug,learner.token)).body.lesson.quiz,null);
    assert.equal((await call("course",learner.token,"POST",{slug,answers:[0,1]})).status,404);
    assert.equal((await call("admin/academy",admin.token,"PATCH",{kind:"quiz",id:lessonId,published:true})).status,200);
    const questions=(await call("course?lesson="+slug,learner.token)).body.lesson.quiz.questions;
    assert.equal(questions.length,2);
    assert.equal(questions[1].choices.en.length,3);
    assert.equal((await call("admin/academy",admin.token,"DELETE",{kind:"question",lessonId,id:extra.body.id})).status,200);
    const detail = await call("course?lesson=" + slug, learner.token);
    assert.equal(detail.status, 200);
    assert.equal("correct" in detail.body.lesson.quiz.questions[0], false);
    assert.equal((await call("course", learner.token, "POST", { slug, answers: [0] })).body.score, 100);
    assert.equal(await db.lessonProgress.count({ where: { lessonId, userId: learner.id } }), 1);
    assert.equal(await db.adminEvent.count({ where: { actor: admin.id, action: { in: ["academy.track.save","academy.module.save","academy.lesson.save"] } } }), 5);
    const extraChoices = { kk: ["Бір", "Екі", "Үш"], ru: ["Один", "Два", "Три"], en: ["One", "Two", "Three"] };
    await db.quizQuestion.update({ where: { id: lessonId + "-q1" }, data: { choices: extraChoices, correct: 1 } });
    assert.equal((await call("admin/academy", admin.token, "POST", { ...lesson, id: lessonId, published: true })).status, 200);
    const preserved = await db.quizQuestion.findUniqueOrThrow({ where: { id: lessonId + "-q1" } });
    assert.equal(preserved.correct, 1);
    assert.equal(preserved.choices.en.length, 3);
    assert.equal(preserved.choices.en[2], "Three");
    assert.equal((await call("admin/academy", learner.token, "DELETE", { kind: "lesson", id: lessonId })).status, 403);
    for (const [kind, id] of [["track", trackId], ["module", moduleId], ["lesson", lessonId], ["quiz", lessonId]]) {
      assert.equal((await call("admin/academy", admin.token, "DELETE", { kind, id })).status, 409);
    }
    const emptyModule = await call("admin/academy", admin.token, "POST", { kind: "module", title: tr, position: 2, trackId });
    assert.equal(emptyModule.status, 201);
    emptyModuleId = emptyModule.body.id;
    assert.equal((await call("admin/academy", admin.token, "DELETE", { kind: "module", id: emptyModuleId })).status, 200);
    assert.equal(await db.adminEvent.count({ where: { actor: admin.id, action: "academy.module.delete" } }), 1);
    assert.equal((await call("admin/academy", admin.token, "POST", { ...lesson, id: lessonId, quiz: {} })).status, 400);
    assert.equal(await db.quizQuestion.count({ where: { quizId: lessonId } }), 1);
  } finally {
    if (lessonId) {
      await db.lessonProgress.deleteMany({ where: { lessonId } });
      await db.quizQuestion.deleteMany({ where: { quizId: lessonId } });
      await db.quiz.deleteMany({ where: { lessonId } });
      await db.lesson.deleteMany({ where: { id: lessonId } });
    }
    if (moduleId) await db.courseModule.deleteMany({ where: { id: moduleId } });
    if (emptyModuleId) await db.courseModule.deleteMany({ where: { id: emptyModuleId } });
    if (trackId) await db.track.deleteMany({ where: { id: trackId } });
    await db.adminEvent.deleteMany({ where: { actor: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
