import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createPrisma } from "../../lib/prisma.ts";
import { FinancePostgres } from "../../lib/finance-postgres.ts";
import { newFinance } from "../../lib/finance-storage.ts";

test("user, admin and public pages render and seeded data is visible", async ({ browser }) => {
  test.setTimeout(180000);
  const url = new URL(process.env.TEST_DATABASE_URL);
  const origin = new URL(process.env.TEST_APP_ORIGIN);
  expect(url.hostname).toBe("127.0.0.1");
  expect(url.pathname).toMatch(/(?:^|[/_-])(?:test|ci)(?:$|[_-])/i);
  expect(origin.hostname).toBe("127.0.0.1");
  const db = createPrisma(url.toString()), store = new FinancePostgres(db);
  const contexts = [], users = [], inventory = [], failures = [];
  const at = new Date().toISOString();

  async function session(role) {
    const context = await browser.newContext({ baseURL: origin.origin });
    contexts.push(context);
    if (role) {
      const user = await store.register("qa-" + randomUUID(), randomUUID());
      users.push(user.id);
      if (role === "ADMIN") await db.user.update({ where: { id: user.id }, data: { role, isAdmin: true } });
      else {
        const ledger = newFinance(at);
        ledger.accounts[0].name = "Сынақ шоты";
        ledger.accounts.push(...Array.from({ length: 9 }, (_, index) => ({
          ...ledger.accounts[0], id: `sample-account-${index + 1}`, name: `Сынақ шоты ${index + 2}`,
        })));
        ledger.transactions = Array.from({ length: 10 }, (_, index) => ({
          id: `sample-${index}`, description: `Сынақ кірісі ${index + 1}`, accountId: ledger.accounts[index].id,
          categoryId: "salary", type: "income", amount: 20000, date: at.slice(0, 10), createdAt: at, updatedAt: at,
        }));
        ledger.goals = Array.from({ length: 10 }, (_, index) => ({
          id: `sample-goal-${index + 1}`, name: `Сынақ жинағы ${index + 1}`, deadline: "", targetAmount: 50000,
          savedAmount: 0, createdAt: at, updatedAt: at,
        }));
        expect(await store.save(user.id, 0, ledger)).toBe(true);
        const lesson = await db.lesson.findFirstOrThrow({ where: { published: true } });
        await db.lessonProgress.create({ data: { userId: user.id, lessonId: lesson.id, score: 100 } });
      }
      const token = await store.createSession(user.id);
      await context.addCookies([{ name: "qarjy_account", value: token, url: origin.origin, httpOnly: true, sameSite: "Strict" }]);
    }
    return context.newPage();
  }

  async function visit(page, path, { name, locator, minimum = 1, status = 200 } = {}) {
    try {
      const response = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(response?.status(), path).toBe(status);
      await expect(page.getByRole("heading", { level: 1, ...(name ? { name } : {}) }).first(), path).toBeVisible();
      let count = null;
      if (locator) {
        const records = page.locator(locator);
        await expect.poll(() => records.count(), { message: path }).toBeGreaterThanOrEqual(minimum);
        count = await records.count();
      }
      inventory.push({ path, count });
    } catch (cause) {
      failures.push(`${path}: ${cause.message}`);
      inventory.push({ path, count: null, failed: true });
    }
  }

  try {
    const guest = await session(null);
    await visit(guest, "/login");
    await visit(guest, "/privacy");
    await visit(guest, "/terms");
    const student = await session("STUDENT");
    await visit(student, "/", { locator: ".step-item", minimum: 3 });
    await visit(student, "/dashboard", { locator: ".chart-month", minimum: 6 });
    await visit(student, "/accounts", { locator: "main .goal-card", minimum: 10 });
    await visit(student, "/categories", { locator: "main .transaction-row", minimum: 11 });
    await visit(student, "/transactions", { locator: "main .transaction-row", minimum: 10 });
    await visit(student, "/goals", { locator: "main .goal-card", minimum: 10 });
    await visit(student, "/calculator", { locator: "main input", minimum: 5 });
    await visit(student, "/learn", { locator: "main ul button.text-link", minimum: 33 });
    await visit(student, "/learn/complete", { locator: "main progress", minimum: 5 });
    await visit(student, "/market", { locator: "main ul button.text-link", minimum: 4 });
    await visit(student, "/simulations", { locator: "main input", minimum: 2 });
    await visit(student, "/supervision", { locator: "main details[open] li", minimum: 40 });
    await visit(student, "/profile", { locator: "main input", minimum: 2 });
    const administrator = await session("ADMIN");
    await visit(administrator, "/admin/accounts", { locator: 'section[aria-label="Оқу көшбасшылары"] li', minimum: 10 });
    await visit(administrator, "/admin/accounts?view=users", { locator: "main tbody tr", minimum: 20 });
    try {
      await administrator.getByRole("button", { name: "Аудит", exact: true }).click({ timeout: 12000 });
      const audit = administrator.locator('section[aria-label="Әкімші әрекеттерінің үлгілері"] li');
      await expect(audit).toHaveCount(10);
      inventory.push({ path: "/admin/accounts · audit", count: await audit.count() });
    } catch (cause) {
      failures.push(`/admin/accounts · audit: ${cause.message}`);
      inventory.push({ path: "/admin/accounts · audit", count: null, failed: true });
    }
    await visit(administrator, "/admin/academy", { locator: "main section > div > h2", minimum: 5 });
    await visit(administrator, "/admin/content", { locator: "main section small", minimum: 10 });
    await visit(administrator, "/admin/market", { locator: "main details", minimum: 10 });
    expect(failures).toEqual([]);
  } finally {
    console.log("PAGE_INVENTORY", JSON.stringify(inventory));
    for (const context of contexts) await context.close();
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
