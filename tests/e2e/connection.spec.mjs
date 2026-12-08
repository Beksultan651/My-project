import { expect, test } from "@playwright/test";

test("a transient failure can recover an existing login without repeating it", async ({ page }) => {
  let signedIn = false;
  let authRequests = 0;
  let failedReads = 0;
  await page.route("**/api/auth/login", async route => {
    authRequests++;
    signedIn = true;
    await route.fulfill({ status: 200, json: { user: { id: "test-user", username: "test-user" } } });
  });
  await page.route("**/api/finance", async route => {
    if (!signedIn) return route.fulfill({ status: 401, json: { error: "unauthenticated" } });
    if (failedReads++ < 2) return route.fulfill({ status: 503, json: { error: "serverUnavailable" } });
    return route.fulfill({ status: 200, json: { user: { id: "test-user", username: "test-user" }, version: 0, data: null } });
  });
  await page.route("**/api/health", route => route.fulfill({ status: 200, json: { status: "ok" } }));
  await page.goto("/");
  await page.locator('input[name="username"]').fill("test-user");
  await page.locator('input[name="password"]').fill("fixture-password-123");
  await page.locator('button[type="submit"]').click();
  await expect(page.locator(".form-error[role=alert]")).toBeVisible();
  await expect.poll(() => failedReads).toBe(2);
  await page.getByRole("button", { name: "Қайталап көру" }).click();
  await expect(page.locator("nav").first()).toBeVisible();
  expect(authRequests).toBe(1);
});

test("connection retry preserves the error until the health check succeeds", async ({ page }) => {
  let reads = 0;
  let checks = 0;
  await page.route("**/api/finance", route => route.fulfill({
    status: reads++ < 2 ? 503 : 401,
    json: { error: reads <= 2 ? "serverUnavailable" : "unauthenticated" },
  }));
  await page.route("**/api/health", route => route.fulfill({
    status: checks++ === 0 ? 503 : 200,
    json: { status: checks === 1 ? "unavailable" : "ok" },
  }));
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Қайталап көру" });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.locator(".form-error[role=alert]")).toBeVisible();
  await retry.click();
  await expect(page.locator(".form-error[role=alert]")).toHaveCount(0);
  await expect(page.locator('input[name="username"]')).toBeVisible();
  expect(checks).toBe(2);
});

test("an unreadable saved snapshot is not described as a connection failure", async ({ page }) => {
  let invalid = true;
  await page.route("**/api/finance", route => route.fulfill({
    status: invalid ? 500 : 401,
    json: { error: invalid ? "storageInvalid" : "unauthenticated" },
  }));
  await page.route("**/api/health", route => route.fulfill({ status: 200, json: { status: "ok" } }));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Сақталған деректерді оқу мүмкін болмады");
  const retry = page.getByRole("button", { name: "Қайталап көру" });
  await retry.click();
  await expect(page.getByRole("alert")).toContainText("Сақталған деректерді оқу мүмкін болмады");
  invalid = false;
  await retry.click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
