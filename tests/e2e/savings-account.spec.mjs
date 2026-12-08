import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test("savings contributions select an account and persist through transaction edits", async ({ page }) => {
  const database = new URL(process.env.TEST_DATABASE_URL);
  const origin = new URL(process.env.TEST_APP_ORIGIN);
  expect(database.hostname).toBe("127.0.0.1");
  expect(database.pathname).toMatch(/(^|[_-])test($|[_-])/i);
  expect(origin.hostname).toBe("127.0.0.1");
  const username = "qa-" + randomUUID();
  const password = randomUUID();
  const fixture = fileURLToPath(new URL("./fixture.mjs", import.meta.url));
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Тіркелу", exact: true }).click();
    await page.locator('input[name="username"]').fill(username);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('input[name="confirm"]').fill(password);
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("nav").first()).toBeVisible();

    await page.goto("/accounts");
    await page.getByRole("button", { name: "Шот қосу", exact: true }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Шот атауы").fill("Сынақ картасы");
    await dialog.getByLabel("Бастапқы баланс").fill("5000");
    await dialog.locator('button[type="submit"]').click();
    await expect(page.getByRole("heading", { name: "Сынақ картасы" })).toBeVisible();

    await page.goto("/goals");
    await page.getByRole("button", { name: "Жаңа мақсат", exact: true }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Мақсат атауы").fill("Кітап");
    await dialog.getByLabel("Қажетті сома, ₸").fill("1000");
    await dialog.locator('button[type="submit"]').click();
    const goal = page.locator(".goal-card").filter({ has: page.getByRole("heading", { name: "Кітап" }) });
    await expect(goal).toBeVisible();
    await goal.getByRole("button", { name: "Жинақты толықтыру" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Қай шоттан алынады").selectOption({ label: "Негізгі шот · KZT" });
    await dialog.getByLabel("Қосылатын сома, ₸").fill("500");
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog.getByRole("alert")).toContainText("жеткілікті қаражат жоқ");
    await dialog.getByLabel("Қай шоттан алынады").selectOption({ label: "Сынақ картасы · KZT" });
    await dialog.locator('button[type="submit"]').click();
    await expect(goal.locator(".goal-amount")).toContainText("500");
    await page.reload();
    await expect(goal.locator(".goal-amount")).toContainText("500");

    await page.goto("/accounts");
    const account = page.locator("article").filter({ has: page.getByRole("heading", { name: "Сынақ картасы" }) });
    await expect(account.locator("dd").first()).toContainText(/4\s?500/);
    await page.goto("/transactions");
    const row = page.locator(".transaction-row").filter({ hasText: "Жинақ: Кітап" });
    await expect(row).toContainText("Сынақ картасы");
    await row.getByRole("button", { name: "Жинақ: Кітап транзакциясын өңдеу" }).click();
    dialog = page.getByRole("dialog");
    await dialog.locator('input[inputmode="decimal"]').fill("600");
    const updated = page.waitForResponse(response => new URL(response.url()).pathname === "/api/finance" && response.request().method() === "PUT");
    await dialog.locator('button[type="submit"]').click();
    expect((await updated).status()).toBe(200);
    await expect(dialog).toBeHidden();
    await page.goto("/goals");
    await expect(goal.locator(".goal-amount")).toContainText("600");
    await page.goto("/transactions");
    await row.getByRole("button", { name: "Жинақ: Кітап транзакциясын жою" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Жою", exact: true }).click();
    await expect(row).toHaveCount(0);
    await page.goto("/goals");
    await expect(goal.locator(".goal-amount strong")).toHaveText(/^0\s*₸$/);
    await page.goto("/accounts");
    await expect(account.locator("dd").first()).toContainText(/5\s?000/);
  } finally {
    const child = spawnSync(process.execPath, [fixture, "cleanup"], {
      input: JSON.stringify({ username }), encoding: "utf8", timeout: 15000,
    });
    if (child.status !== 0) throw new Error("Isolated browser fixture cleanup failed.");
  }
});
