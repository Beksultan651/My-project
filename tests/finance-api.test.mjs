import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { tokenHash } from "../lib/finance-credentials.ts";
import { FinancePostgres } from "../lib/finance-postgres.ts";
import { newFinance } from "../lib/finance-storage.ts";
import { createPrisma } from "../lib/prisma.ts";

test("finance API keeps each resource private and rejects expired or logged-out sessions", async () => {
  const url = process.env.TEST_DATABASE_URL;
  const origin = process.env.TEST_APP_ORIGIN;
  assert.ok(url && origin);
  assert.equal(new URL(url).hostname, "127.0.0.1");
  assert.equal(new URL(origin).hostname, "127.0.0.1");
  const db = createPrisma(url);
  const store = new FinancePostgres(db);
  const users = [];

  async function fixture() {
    const username = "qa-" + randomUUID();
    const user = await store.register(username, randomUUID());
    users.push(user.id);
    return { ...user, token: await store.createSession(user.id) };
  }

  function request(path, token, method = "GET", body, source = origin) {
    return fetch(origin + path, {
      method,
      headers: { origin: source, cookie: "qarjy_account=" + token, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  try {
    const a = await fixture();
    const b = await fixture();
    const time = new Date().toISOString();
    const ledger = newFinance(time);
    const day = time.slice(0, 10);
    ledger.accounts[0] = { ...ledger.accounts[0], name: "B account" };
    ledger.categories = [...ledger.categories, { id: "b-income", type: "income", name: "B category" }];
    ledger.transactions = [{
      id: "b-only", accountId: ledger.accounts[0].id, categoryId: "b-income", type: "income",
      amount: 12001, date: day, description: "B transaction", createdAt: time, updatedAt: time,
    }];
    ledger.goals = [{
      id: "b-goal", name: "B goal", targetAmount: 120000, savedAmount: 100, deadline: "",
      createdAt: time, updatedAt: time,
    }];
    ledger.budget = { ...ledger.budget, income: "1234.50" };
    const owner = await request("/api/finance", b.token, "PUT", { userId: b.id, version: 0, data: ledger });
    assert.equal(owner.status, 200);
    const foreign = await request("/api/finance?userId=" + b.id, a.token);
    assert.equal(foreign.status, 200);
    assert.deepEqual((await foreign.json()).data, null);
    const responses = await Promise.all([
      request("/api/finance", a.token, "PUT", { userId: b.id, version: 1, data: newFinance(time) }),
      request("/api/finance", a.token, "PUT", { userId: a.id, version: 0, data: newFinance(time) }, "https://cross-origin.example.test"),
    ]);
    assert.deepEqual(responses.map((response) => response.status), [409, 403]);
    assert.deepEqual((await store.read(b.id)).data, ledger);
    await db.session.update({ where: { tokenHash: tokenHash(a.token) }, data: { expires: BigInt(Date.now() - 1) } });
    assert.equal((await request("/api/finance", a.token)).status, 401);
    const rotated = await store.createSession(b.id, b.token);
    assert.equal(await store.session(b.token), null);
    assert.equal((await request("/api/auth/logout", rotated, "POST")).status, 200);
    assert.equal((await request("/api/finance", rotated)).status, 401);
    const health = await request("/api/health", "");
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");
    assert.equal(health.headers.get("x-frame-options"), "DENY");
    assert.deepEqual(await health.json(), { status: "ok" });
  } finally {
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
