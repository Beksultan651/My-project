import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, request, test } from "@playwright/test";

function fixture(action, data) {
  const script = fileURLToPath(new URL("./market-fixture.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, action], {
    input: JSON.stringify(data), encoding: "utf8", timeout: 15000,
  });
  if (result.status !== 0) throw new Error("Test fixture failed: " + action);
}

test("administrator manages a scenario and resets a consented virtual portfolio", async ({ page }) => {
  const origin = process.env.TEST_APP_ORIGIN;
  const password = randomUUID();
  const data = {
    admin: "qa-" + randomUUID(),
    learner: "qa-" + randomUUID(),
    symbol: "Q" + randomUUID().replaceAll("-", "").slice(0, 7).toUpperCase(),
    scenario: "qa-scenario-" + randomUUID(),
  };
  const headers = { origin };
  const learnerContext = await request.newContext({ baseURL: origin });
  try {
    expect((await page.request.post("/api/auth/register", { headers, data: { username: data.admin, password } })).status()).toBe(201);
    fixture("admin", data);
    expect((await learnerContext.post("/api/auth/register", { headers, data: { username: data.learner, password } })).status()).toBe(201);
    fixture("grant", data);
    expect((await learnerContext.post("/api/market", { headers, data: { action: "sync" } })).status()).toBe(200);
    expect((await learnerContext.post("/api/market", {
      headers, data: { id: randomUUID(), symbol: "ARQA", isBuy: true, quantity: 1 },
    })).status()).toBe(201);
    const savedResponse = await learnerContext.get("/api/market", { headers });
    expect(savedResponse.status()).toBe(200);
    const savedMarket = await savedResponse.json();
    expect(savedMarket.positions).toEqual(expect.arrayContaining([
      expect.objectContaining({ symbol: "ARQA", quantity: 1 }),
    ]));
    expect(savedMarket.orders).toEqual(expect.arrayContaining([
      expect.objectContaining({ symbol: "ARQA", isBuy: true, quantity: 1 }),
    ]));
    const learnerBrowser = await page.context().browser().newContext({
      baseURL: origin, storageState: await learnerContext.storageState(),
    });
    try {
      const marketPage = await learnerBrowser.newPage();
      await marketPage.goto("/market");
      await expect(marketPage.getByRole("img", { name: /Портфель құрамы.*ARQA/ })).toHaveCount(1);
      await marketPage.reload();
      await expect(marketPage.getByRole("img", { name: /Портфель құрамы.*ARQA/ })).toBeVisible();
      await expect(marketPage.getByRole("link", { name: "KASE: акциялар тізімі" })).toHaveAttribute("href", "https://kase.kz/kz/investors/instruments/shares");
    } finally {
      await learnerBrowser.close();
    }

    await page.goto("/admin/market");
    await expect(page.getByRole("heading", { name: "Оқу нарығын басқару" })).toBeVisible();
    await page.getByRole("button", { name: "Құрал қосу" }).click();
    const instrument = page.getByRole("dialog");
    await instrument.getByLabel("Ticker").fill(data.symbol);
    await instrument.getByLabel("Атауы").fill("QA Asset");
    await instrument.getByLabel("Сектор").fill("QA");
    const instrumentSave = page.waitForResponse((response) => response.url().endsWith("/api/admin/market") && response.request().method() === "POST");
    await instrument.getByRole("button", { name: "Сақтау" }).click();
    expect((await instrumentSave).status()).toBe(200);
    await expect(page.getByText(data.symbol + " · QA Asset")).toBeVisible();

    await page.getByRole("button", { name: "Сценарий қосу" }).click();
    const scenario = page.getByRole("dialog");
    await scenario.getByLabel("Атауы").fill(data.scenario);
    await scenario.getByLabel("Басталуы").fill(new Date(Date.now() + 172800000).toISOString().slice(0, 16));
    await scenario.getByLabel("Аяқталуы").fill(new Date(Date.now() + 259200000).toISOString().slice(0, 16));
    const scenarioSave = page.waitForResponse((response) => response.url().endsWith("/api/admin/market") && response.request().method() === "POST");
    await scenario.getByRole("button", { name: "Сақтау" }).click();
    expect((await scenarioSave).status()).toBe(200);
    const row = page.locator("p").filter({ hasText: data.scenario });
    await row.getByRole("button", { name: "Өңдеу" }).click();
    await page.getByRole("dialog").getByLabel("Атауы").fill(data.scenario + "-edited");
    const scenarioUpdate = page.waitForResponse((response) => response.url().endsWith("/api/admin/market") && response.request().method() === "POST");
    await page.getByRole("dialog").getByRole("button", { name: "Сақтау" }).click();
    expect((await scenarioUpdate).status()).toBe(200);
    await expect(page.getByText(data.scenario + "-edited", { exact: false })).toBeVisible();

    const portfolio = page.locator("details").filter({ hasText: data.learner });
    await portfolio.locator("summary").click();
    page.on("dialog", (dialog) => dialog.accept());
    const reset = page.waitForResponse((response) => response.url().endsWith("/api/admin/market") && response.request().method() === "POST");
    await portfolio.getByRole("button", { name: "Портфельді қайта бастау" }).click();
    expect((await reset).status()).toBe(200);
    const market = await (await learnerContext.get("/api/market", { headers })).json();
    expect(market.positions).toHaveLength(0);
    expect(market.cash).toBe(market.startingCash);

    const edited = page.locator("p").filter({ hasText: data.scenario + "-edited" });
    const cancel = page.waitForResponse((response) => response.url().endsWith("/api/admin/market") && response.request().method() === "POST");
    await edited.getByRole("button", { name: "Жою" }).click();
    expect((await cancel).status()).toBe(200);
  } finally {
    await learnerContext.dispose();
    fixture("cleanup", data);
  }
});
