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
    const password = randomUUID();
    const user = await store.register(username, password);
    users.push(user.id);
    return { ...user, password, token: await store.createSession(user.id) };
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
    assert.equal((await request("/api/finance", b.token, "PUT", { userId: b.id, version: 1, data: ledger, unexpected: true })).status, 400);
    assert.equal((await request("/api/finance", b.token, "PUT", { userId: b.id, version: 1, source: "legacy" })).status, 400);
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

    const firstDevice = await store.createSession(b.id);
    const extraDevice = await store.createSession(b.id);
    const browser = await request("/api/auth/sessions", firstDevice);
    assert.equal(browser.status, 200);
    const { items } = await browser.json();
    assert.equal(items.length, 2);
    assert.equal(items.filter((item) => item.current).length, 1);
    assert.ok(items.every((item) => Object.keys(item).sort().join(",") === "current,expiresAt"));
    const passwordChange = { currentPassword: b.password, newPassword: randomUUID() };
    assert.equal((await request("/api/auth/sessions", firstDevice, "PATCH", { ...passwordChange, currentPassword: randomUUID() })).status, 403);
    const changed = await request("/api/auth/sessions", firstDevice, "PATCH", passwordChange);
    assert.equal(changed.status, 200);
    const cookie = changed.headers.get("set-cookie");
    assert.ok(cookie);
    const replacement = cookie.split(";")[0].slice("qarjy_account=".length);
    assert.equal(await store.session(firstDevice), null);
    assert.equal(await store.session(extraDevice), null);
    assert.equal((await request("/api/auth/login", "", "POST", { username: b.username, password: b.password })).status, 401);
    assert.deepEqual(await store.login(b.username, passwordChange.newPassword), { id: b.id, username: b.username });
    assert.equal((await request("/api/auth/sessions", replacement, "DELETE", undefined, "https://cross-origin.example.test")).status, 403);
    const globalSignOut = await request("/api/auth/sessions", replacement, "DELETE");
    assert.equal(globalSignOut.status, 200);
    assert.ok(globalSignOut.headers.get("set-cookie")?.includes("Max-Age=0"));
    assert.equal((await request("/api/finance", replacement)).status, 401);
    const admin = await fixture();
    await db.user.update({ where: { id: admin.id }, data: { isAdmin: true, role: "ADMIN" } });
    const report = await store.createSession(b.id);
    assert.equal((await request("/api/complaints", report, "POST", { message: "Isolated review fixture", reviewed: true })).status, 400);
    assert.equal((await request("/api/complaints", report, "POST", { message: "Isolated review fixture" })).status, 201);
    const complaint = await db.complaint.findFirstOrThrow({ where: { userId: b.id } });
    assert.equal((await request("/api/complaints", report, "PATCH", { id: complaint.id })).status, 403);
    for (let i = 0; i < 2; i++) assert.equal((await request("/api/complaints", admin.token, "PATCH", { id: complaint.id })).status, 200);
    assert.equal(await db.adminEvent.count({ where: { actor: admin.id, action: "complaint.review", reference: complaint.id } }), 1);

    const extraSession = await store.createSession(b.id);
    await db.supervision.create({ data: { studentId: b.id, adminId: admin.id, active: true } });
    assert.equal((await request("/api/profile/archive", "", "POST", { password: passwordChange.newPassword })).status, 401);
    assert.equal((await request("/api/profile/archive", report, "POST", { password: passwordChange.newPassword }, "https://cross-origin.example.test")).status, 403);
    assert.equal((await request("/api/profile/archive", admin.token, "POST", { password: admin.password })).status, 403);
    assert.equal((await request("/api/profile/archive", report, "POST", { password: randomUUID() })).status, 403);
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: b.id } })).status, "ACTIVE");
    const archive = await request("/api/profile/archive", report, "POST", { password: passwordChange.newPassword });
    assert.equal(archive.status, 200);
    assert.ok(archive.headers.get("set-cookie")?.includes("Max-Age=0"));
    assert.equal((await db.user.findUniqueOrThrow({ where: { id: b.id } })).status, "ARCHIVED");
    assert.equal(await db.session.count({ where: { userId: b.id } }), 0);
    assert.equal((await db.supervision.findUniqueOrThrow({ where: { studentId_adminId: { studentId: b.id, adminId: admin.id } } })).active, false);
    assert.equal((await request("/api/finance", extraSession)).status, 401);
    assert.equal((await request("/api/auth/login", "", "POST", { username: b.username, password: passwordChange.newPassword })).status, 403);
    assert.deepEqual((await store.read(b.id)).data, ledger);
    assert.equal(await db.adminEvent.count({ where: { actor: b.id, action: "account.self_archive" } }), 1);

    const deletion = await fixture();
    assert.equal(await store.save(deletion.id, 0, ledger), true);
    await db.supervision.create({ data: { studentId: deletion.id, adminId: admin.id } });
    await db.coachMessage.create({ data: { studentId: deletion.id, adminId: admin.id, body: "Fixture", fromAdmin: true, advice: false } });
    const confirmation = { confirmUsername: deletion.username, password: deletion.password };
    assert.equal((await request("/api/profile/archive", deletion.token, "DELETE", { ...confirmation, confirmUsername: b.username })).status, 400);
    assert.equal((await request("/api/profile/archive", deletion.token, "DELETE", confirmation, "https://cross-origin.example.test")).status, 403);
    assert.equal((await request("/api/profile/archive", deletion.token, "DELETE", confirmation)).status, 200);
    assert.equal(await db.user.count({ where: { id: deletion.id } }), 0);
    assert.equal(await db.ledger.count({ where: { userId: deletion.id } }), 0);
    assert.equal(await db.coachMessage.count({ where: { studentId: deletion.id } }), 0);
    assert.equal((await request("/api/finance", deletion.token)).status, 401);

    const invalidLogin = { username: "qa-" + randomUUID(), password: randomUUID() };
    async function tryLogin() { return (await request("/api/auth/login", "", "POST", invalidLogin)).status; }
    for (let i = 0; i < 8; i++) assert.equal(await tryLogin(), 401);
    assert.equal(await tryLogin(), 429);
    const health = await request("/api/health", "");
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");
    assert.equal(health.headers.get("x-frame-options"), "DENY");
    assert.deepEqual(await health.json(), { status: "ok" });
  } finally {
    await db.adminEvent.deleteMany({ where: { actor: { in: users } } });
    await db.supervision.deleteMany({ where: { OR: [{ studentId: { in: users } }, { adminId: { in: users } }] } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
