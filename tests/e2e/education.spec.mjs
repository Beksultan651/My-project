import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const fixture = fileURLToPath(new URL("./fixture.mjs", import.meta.url));
function cleanup(username) {
  const child = spawnSync(process.execPath, [fixture, "cleanup"], { input: JSON.stringify({ username }), encoding: "utf8", timeout: 15000 });
  if (child.status !== 0) throw new Error("Isolated browser fixture cleanup failed.");
}
test("short lessons and saved progress remain available when the course catalog fails", async ({ page }) => {
  const database = new URL(process.env.TEST_DATABASE_URL), origin = new URL(process.env.TEST_APP_ORIGIN);
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toMatch(/(^|[_-])test($|[_-])/i);
  expect(origin.hostname).toBe("127.0.0.1");
  const username = "qa-" + randomUUID(), password = randomUUID();
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Тіркелу", exact: true }).click();
    await page.locator('input[name="username"]').fill(username);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('input[name="confirm"]').fill(password);
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("nav").first()).toBeVisible();
    await page.route("**/api/course**", route => route.fulfill({ status: 503, json: { error: "unavailable" } }));
    await page.goto("/learn");
    await expect(page.locator(".form-error[role=alert]")).toContainText("Қысқаша сабақтарды");
    await page.getByRole("button", { name: "Жеке бюджет неден басталады?" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("70 000 ₸").check();
    await dialog.getByRole("button", { name: "Сабақты аяқтау" }).click();
    await expect(dialog.getByRole("status")).toContainText("Сабақ аяқталды");
    await dialog.getByRole("button").first().click();
    await page.reload();
    await expect(page.getByText(/сабақ аяқталды.*1 \/ 10/)).toBeVisible();
  } finally { cleanup(username); }
});

test("legacy schema returns published lessons and rejects drafts", async ({ page }) => {
  test.skip(process.env.TEST_LEGACY_SCHEMA !== "1", "Only the isolated legacy schema has these fixtures.");
  const database = new URL(process.env.TEST_DATABASE_URL), origin = new URL(process.env.TEST_APP_ORIGIN);
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toMatch(/(^|[_-])test($|[_-])/i);
  expect(origin.hostname).toBe("127.0.0.1");
  const username = "qa-" + randomUUID(), password = randomUUID();
  try {
    const registration = await page.request.post("/api/auth/register", { headers: { origin: origin.origin }, data: { username, password } });
    expect(registration.status()).toBe(201);
    const catalog = await page.request.get("/api/course");
    expect(catalog.status()).toBe(200);
    const body = await catalog.json();
    expect(body.tracks[0].modules[0].lessons.map(item => item.slug)).toEqual(["test-lesson"]);
    const detail = await page.request.get("/api/course?lesson=test-lesson");
    expect(detail.status()).toBe(200);
    expect((await detail.json()).lesson.quiz.questions).toHaveLength(1);
    expect((await page.request.get("/api/course?lesson=test-draft")).status()).toBe(404);
    const finish = await page.request.post("/api/course", { headers: { origin: origin.origin }, data: { slug: "test-lesson", answers: [0] } });
    expect(finish.status()).toBe(200);
    expect((await finish.json()).score).toBe(100);
  } finally { cleanup(username); }
});
