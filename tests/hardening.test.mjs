import assert from "node:assert/strict";
import test from "node:test";
import { csvDocument } from "../lib/csv.ts";
import { allowAttempt, sameOrigin, sessionCookie } from "../lib/finance-http.ts";
import { localToday, MAX_MONEY, parseMoney } from "../lib/finance.ts";

test("CSV text is quoted and spreadsheet formulas stay text", () => {
  assert.equal(csvDocument([[` normal;"quoted"\ntext`, "   =formula", " \tordinary", "+6", "-7", "@row", "\rtext", "plain", 125.5]]),
    "\ufeff" + `" normal;""quoted""\ntext";"'   =formula";"' \tordinary";"'+6";"'-7";"'@row";"'\rtext";"plain";125.5`);
});

test("Qarjy reporting days use Kazakhstan time at UTC midnight boundaries", () => {
  assert.equal(localToday(new Date("2026-11-30T18:59:00Z")), "2026-11-30");
  assert.equal(localToday(new Date("2026-11-30T19:00:00Z")), "2026-12-01");
});

test("money rejects negatives, special values, overflow and excess precision", () => {
  for (const text of ["-1", "NaN", "Infinity", "1.001", "1e2", "1000000000.01", "999999999999", ""]) {
    assert.equal(parseMoney(text), null, text);
  }
  assert.equal(parseMoney("1000000000"), MAX_MONEY);
  assert.equal(parseMoney("12,03"), 1203);
});

test("the authentication limiter refuses requests after the configured limit", () => {
  const key = "test-login-" + crypto.randomUUID();
  for (let i = 0; i < 8; i++) assert.equal(allowAttempt(key, 8), true);
  assert.equal(allowAttempt(key, 8), false);
});

test("secure production origins use secure cookies and reject mismatched origins", () => {
  const configured = process.env.QARJY_ORIGIN;
  const mode = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    delete process.env.QARJY_ORIGIN;
    const request = new Request("http://proxy.local/api/auth/login", { headers: { host: "app.example.test", origin: "http://app.example.test" } });
    assert.equal(sameOrigin(request), false);
    process.env.QARJY_ORIGIN = "https://app.example.test";
    const proxy = new Request("http://proxy.local/api/auth/login", { headers: { origin: "https://app.example.test" } });
    assert.equal(sameOrigin(proxy), true);
    assert.match(sessionCookie(proxy), /; Secure/);
    assert.equal(sameOrigin(request), false);
    assert.equal(sameOrigin(new Request(proxy.url)), false);
  } finally {
    if (configured === undefined) delete process.env.QARJY_ORIGIN; else process.env.QARJY_ORIGIN = configured;
    if (mode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = mode;
  }
});
