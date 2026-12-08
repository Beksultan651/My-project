import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

test("offline KASE catalog opens a stock and bond, keeps holdings and sells all", async ({ page }) => {
  test.setTimeout(120000);
  const origin = new URL(process.env.TEST_APP_ORIGIN).origin;
  const username = "qa-" + randomUUID();
  const headers = { origin };
  const getMarket = async () => {
    const response = await page.request.get("/api/market");
    expect(response.status()).toBe(200);
    return response.json();
  };
  try {
    expect((await page.request.post("/api/auth/register", { headers, data: { username, password: randomUUID() } })).status()).toBe(201);
    await page.goto("/market");
    await expect(page.getByText("Оқу симуляциясы. Инвестициялық кеңес емес.")).toBeVisible();
    await expect(page.getByRole("button", { name: "ARQA · Arqa Solar", exact: true })).toBeVisible();
    for (const ticker of ["AIRA", "ABK024_330"]) {
      const baseline = await getMarket();
      await page.getByLabel("Аты немесе тикері").fill(ticker);
      const catalog = page.getByRole("region", { name: "KASE каталогы", exact: true });
      await expect(catalog.getByText(ticker, { exact: true })).toBeVisible();
      await expect(catalog.getByText("KASE акциялары мен облигацияларының офлайн іріктемесі")).toBeVisible();
      await catalog.getByRole("button", { name: "Виртуалды портфельде сынау" }).click();
      await expect(page.getByRole("img", { name: "Модельдік баға, нақты баға белгіленімі емес", exact: true })).toBeVisible();
      const quantity = page.getByRole("spinbutton", { name: "Саны", exact: true });
      await quantity.press("ControlOrMeta+a");
      await quantity.press("Backspace");
      await quantity.press("2");
      await expect(quantity).toHaveValue("2");
      await page.getByRole("button", { name: "Виртуалды тапсырыс", exact: true }).click();
      await expect(page.getByText("Тапсырыс орындалды", { exact: true })).toBeVisible();
      const purchased = await getMarket();
      expect(purchased.orders.find(order => order.instrument.ticker === ticker)?.quantity).toBe(2);
      await page.reload();
      await expect(page.getByRole("img", { name: new RegExp("Портфель құрамы.*" + ticker) })).toBeVisible();
      await page.getByRole("button", { name: "Барлығын сату", exact: true }).click();
      await expect(page.getByLabel("Саны", { exact: true })).toHaveValue("2");
      await page.getByRole("button", { name: "Виртуалды тапсырыс", exact: true }).click();
      await expect(page.getByText("Тапсырыс орындалды", { exact: true })).toBeVisible();
      const result = await getMarket();
      const [sale, buy] = result.orders.filter(order => order.instrument.ticker === ticker);
      expect(sale.isBuy).toBe(false);
      expect(buy.isBuy).toBe(true);
      expect(result.positions).toHaveLength(0);
      const expected = (BigInt(sale.price) - BigInt(buy.price)) * 2n - BigInt(sale.fee) - BigInt(buy.fee);
      expect(BigInt(sale.realizedPnl)).toBe(expected);
      expect(BigInt(result.cash)).toBe(BigInt(baseline.cash) + expected);
    }
  } finally {
    const fixture = fileURLToPath(new URL("./fixture.mjs", import.meta.url));
    const cleanup = spawnSync(process.execPath, [fixture, "cleanup"], { input: JSON.stringify({ username }), timeout: 15000 });
    expect(cleanup.status).toBe(0);
  }
});
