import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

function fixture(mode, data) {
  const script = fileURLToPath(new URL("./fixture.mjs", import.meta.url));
  // Run the generated Prisma client under Node's native TypeScript loader.
  const child = spawnSync(process.execPath, [script, mode], {
    input: JSON.stringify(data), encoding: "utf8", timeout: 15000,
  });
  if (child.status !== 0) throw new Error("Browser fixture failed: " + mode);
  return JSON.parse(child.stdout);
}

test("invitation, registration, finance records, dashboard and logout", async ({ page }) => {
  const origin = new URL(process.env.TEST_APP_ORIGIN);
  const url = new URL(process.env.TEST_DATABASE_URL);
  expect(origin.hostname).toBe("127.0.0.1");
  expect(url.hostname).toBe("127.0.0.1");
  const username = "qa-" + randomUUID();
  const password = randomUUID();
  const code = randomBytes(24).toString("base64url");
  const { adminId } = fixture("setup", { code });
  try {

    await page.goto("/");
    await page.getByRole("button", { name: "Тіркелу", exact: true }).click();
    await page.locator('input[name="username"]').fill(username);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('input[name="confirm"]').fill(password);
    await page.locator('input[name="fullName"]').fill("Сынақ қолданушысы");
    await page.locator('input[name="email"]').fill(username + "@example.test");
    await page.locator('input[name="invitation"]').fill(code);
    const registered = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/register");
    await page.locator('button[type="submit"]').click();
    expect((await registered).status()).toBe(202);
    expect(fixture("approve", { username, adminId }).status).toBe(200);

    await page.getByRole("button", { name: "Кіру", exact: true }).click();
    await page.locator('input[name="username"]').fill(username);
    await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("nav").first()).toBeVisible();
    await page.goto("/accounts");
    await page.getByRole("button", { name: "Шот қосу", exact: true }).click();
    const account = page.getByRole("dialog");
    await account.getByLabel("Шот атауы").fill("Оқу шоты");
    await account.locator('button[type="submit"]').click();
    await expect(page.getByText("Оқу шоты", { exact: true })).toBeVisible();

    await page.goto("/transactions");
    await page.getByRole("button", { name: "Транзакция қосу", exact: true }).first().click();
    const transaction = page.getByRole("dialog");
    await transaction.locator("input").first().fill("Сынақ кірісі");
    const accountPicker = transaction.getByRole("combobox", { name: "Шот", exact: true });
    await accountPicker.selectOption({ label: "Оқу шоты · KZT" });
    await transaction.getByRole("button", { name: "Кіріс", exact: true }).click();
    await transaction.locator('input[inputmode="decimal"]').fill("17500");
    await transaction.locator('button[type="submit"]').click();
    await expect(page.getByText("Сынақ кірісі", { exact: true })).toBeVisible();

    await page.goto("/dashboard");
    await expect(page.getByText("Сынақ кірісі", { exact: true })).toBeVisible();
    await page.goto("/goals");
    await page.getByRole("button", { name: "Жаңа мақсат", exact: true }).click();
    const goal = page.getByRole("dialog");
    await goal.locator("input").nth(0).fill("Кітап қоры");
    await goal.locator("input").nth(1).fill("12500");
    await goal.locator('button[type="submit"]').click();
    await expect(page.getByRole("heading", { name: "Кітап қоры" })).toBeVisible();
    await page.getByRole("button", { name: "Шығу", exact: true }).first().click();
    await expect(page.locator('input[name="username"]')).toBeVisible();
    const after = await page.request.get("/api/finance");
    expect(after.status()).toBe(401);
  } finally {
    fixture("cleanup", { username, adminId });
  }
});
