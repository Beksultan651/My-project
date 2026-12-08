import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { createPrisma } from "../../lib/prisma.ts";

const fixture = fileURLToPath(new URL("./fixture.mjs", import.meta.url));
function cleanup(username) {
  const child = spawnSync(process.execPath, [fixture, "cleanup"], { input: JSON.stringify({ username }), encoding: "utf8", timeout: 15000 });
  if (child.status !== 0) throw new Error("Isolated browser fixture cleanup failed.");
}
test("the learning path recovers from a catalog error and saves completion after reload", async ({ page }) => {
  const database = new URL(process.env.TEST_DATABASE_URL), origin = new URL(process.env.TEST_APP_ORIGIN);
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toMatch(/(^|[_-])test($|[_-])/i);
  expect(origin.hostname).toBe("127.0.0.1");
  const username = "qa-" + randomUUID(), password = randomUUID();
  try {
    const registration = await page.request.post("/api/auth/register", { headers: { origin: origin.origin }, data: { username, password } });
    expect(registration.status()).toBe(201);
    await page.route("**/api/course", route => route.fulfill({ status: 503, json: { error: "unavailable" } }), { times: 1 });
    await page.goto("/learn", { waitUntil: "domcontentloaded" });
    const error = page.getByRole("alert").filter({ hasText: "Оқу каталогын жүктеу мүмкін болмады." });
    await expect(error).toBeVisible();
    await page.unroute("**/api/course");
    const recovered = page.waitForResponse(response => new URL(response.url()).pathname === "/api/course" && response.status() === 200);
    await error.getByRole("button", { name: "Қайталап көру" }).click();
    await recovered;
    await page.getByRole("button", { name: "Жеке бюджет неден басталады?" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("70 000 ₸").check();
    await dialog.getByRole("button", { name: "Сабақты аяқтау" }).click();
    await expect(dialog.getByText("Нәтиже · 100%", { exact: true })).toBeVisible();
    await dialog.getByRole("button").first().click();
    await page.reload();
    await page.getByRole("link", { name: "Оқу қорытындысы", exact: true }).click();
    await expect(page.getByRole("progressbar", { name: "Қаржылық сауаттылық" })).toHaveAttribute("value", "1");
  } finally { cleanup(username); }
});

test("the course returns published lessons, rejects drafts and saves quiz progress", async ({ page }) => {
  const database = new URL(process.env.TEST_DATABASE_URL), origin = new URL(process.env.TEST_APP_ORIGIN);
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toMatch(/(^|[_-])test($|[_-])/i);
  expect(origin.hostname).toBe("127.0.0.1");
  const username = "qa-" + randomUUID(), password = randomUUID();
  const track = "qa-" + randomUUID(), moduleId = `${track}-module`;
  const published = `${track}-published`, draft = `${track}-draft`;
  const title = { kk: "Сынақ сабағы", ru: "Тестовый урок", en: "Test lesson" };
  const choices = { kk: ["Иә", "Жоқ"], ru: ["Да", "Нет"], en: ["Yes", "No"] };
  const db = createPrisma(database.toString());
  try {
    await db.track.create({ data: { id: track, slug: track, title, published: true, modules: { create: {
      id: moduleId, title, published: true, lessons: { create: [published, draft].map(slug => ({
        id: slug, slug, title, published: slug === published, contentKk: title.kk, contentRu: title.ru, contentEn: title.en,
        quiz: { create: { questions: { create: { id: `${slug}-q`, prompt: title, choices, correct: 0, explanation: title } } } },
      })) },
    } } } });
    const registration = await page.request.post("/api/auth/register", { headers: { origin: origin.origin }, data: { username, password } });
    expect(registration.status()).toBe(201);
    const catalog = await page.request.get("/api/course");
    expect(catalog.status()).toBe(200);
    const body = await catalog.json();
    const items = body.tracks.find(item => item.slug === track).modules[0].lessons;
    expect(items.map(item => item.slug)).toEqual([published]);
    const detail = await page.request.get(`/api/course?lesson=${published}`);
    expect(detail.status()).toBe(200);
    expect((await detail.json()).lesson.quiz.questions).toHaveLength(1);
    expect((await page.request.get(`/api/course?lesson=${draft}`)).status()).toBe(404);
    const finish = await page.request.post("/api/course", { headers: { origin: origin.origin }, data: { slug: published, answers: [0] } });
    expect(finish.status()).toBe(200);
    expect((await finish.json()).score).toBe(100);
    const after = await (await page.request.get("/api/course")).json();
    expect(after.tracks.find(item => item.slug === track).modules[0].lessons[0].progress[0].score).toBe(100);
  } finally {
    try {
      cleanup(username);
      await db.$transaction([
        db.quizQuestion.deleteMany({ where: { quizId: { in: [published, draft] } } }),
        db.quiz.deleteMany({ where: { lessonId: { in: [published, draft] } } }),
        db.lesson.deleteMany({ where: { moduleId } }),
        db.courseModule.deleteMany({ where: { id: moduleId } }),
        db.track.deleteMany({ where: { id: track } }),
      ]);
    } finally { await db.$disconnect(); }
  }
});
