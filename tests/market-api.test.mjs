import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { FinancePostgres } from "../lib/finance-postgres.ts";
import { createPrisma } from "../lib/prisma.ts";

test("virtual market endpoints isolate portfolios and enforce role", async () => {
  const url = process.env.TEST_DATABASE_URL;
  const origin = process.env.TEST_APP_ORIGIN;
  assert.equal(new URL(url).hostname, "127.0.0.1");
  assert.equal(new URL(origin).hostname, "127.0.0.1");
  const db = createPrisma(url);
  const store = new FinancePostgres(db);
  const users = [];
  async function fixture(admin) {
    const user = await store.register("qa-" + randomUUID(), randomUUID());
    users.push(user.id);
    if (admin) await db.user.update({ where: { id: user.id }, data: { role: "ADMIN", isAdmin: true } });
    return { ...user, token: await store.createSession(user.id) };
  }
  async function call(path, user, body) {
    const response = await fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: { origin, "content-type": "application/json", cookie: user ? "qarjy_account=" + user.token : "" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await response.json() };
  }
  try {
    const admin = await fixture(true), first = await fixture(false), other = await fixture(false);
    assert.equal((await call("/api/market", null)).status, 401);
    assert.equal((await call("/api/admin/market", first)).status, 403);
    const instruments = await db.instrument.findMany({ where: { enabled: true }, select: { symbol: true, kind: true } });
    const stock = instruments.find(x => x.kind === "STOCK"), bond = instruments.find(x => x.kind === "BOND");
    assert.ok(stock && bond);
    assert.equal((await call("/api/market", first, { action: "sync" })).status, 200);
    const before = await call("/api/market", first);
    assert.equal(before.status, 200);
    for (const instrument of [stock, bond]) {
      const order = { id: randomUUID(), symbol: instrument.symbol, isBuy: true, quantity: 1 };
      const result = await call("/api/market", first, order);
      assert.ok([200, 201].includes(result.status), String(result.status));
    }
    const after = await call("/api/market", first);
    assert.equal(after.data.positions.length, 2);
    assert.ok(BigInt(after.data.cash) < BigInt(before.data.cash));
    const unconnected = await call("/api/admin/market", admin);
    assert.equal(unconnected.data.leaderboard.some(x => x.userId === first.id), false);
    await db.supervision.create({ data: { adminId: admin.id, studentId: first.id, active: true } });
    const scenario = {action:"scenario",name:"Fixture "+randomUUID(),startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:new Date(Date.now()+172800000).toISOString(),stockBps:50,yieldBps:10};
    assert.equal((await call("/api/admin/market",admin,scenario)).status,200);
    const scheduled=await db.scenario.findFirstOrThrow({where:{name:scenario.name}});
    try {
      assert.equal((await call("/api/admin/market",admin,{...scenario,id:scheduled.id,stockBps:-75})).status,200);
      assert.equal((await db.scenario.findUniqueOrThrow({where:{id:scheduled.id}})).stockBps,-75);
      assert.equal((await call("/api/admin/market",admin,{action:"cancelScenario",id:scheduled.id})).status,200);
    }finally{await db.scenario.deleteMany({where:{id:scheduled.id}});}
    const reset={action:"reset",userId:first.id,requestId:"local-fixture-1-testcase"};
    assert.equal((await call("/api/admin/market",first,reset)).status,403);
    assert.equal((await call("/api/admin/market",admin,reset)).status,200);
    const resetAccount=await call("/api/market",first);
    assert.equal(resetAccount.data.positions.length,0);
    assert.equal(resetAccount.data.cash,resetAccount.data.startingCash);
    assert.equal((await call("/api/admin/market",admin,reset)).status,200);
    assert.equal(await db.adminEvent.count({where:{id:reset.requestId}}),1);
    const allowed = await call("/api/admin/market", admin);
    assert.equal(allowed.data.leaderboard.some(x => x.userId === first.id), true);
    await db.supervision.update({ where: { studentId_adminId: { studentId: first.id, adminId: admin.id } }, data: { active: false } });
    assert.equal((await call("/api/admin/market", admin)).data.leaderboard.some(x => x.userId === first.id), false);
    assert.equal((await call("/api/admin/market",admin,{...reset,requestId:randomUUID()})).status,403);
    const forbiddenExport=await fetch(origin+"/api/profile/export?format=json");
    assert.equal(forbiddenExport.status,401);
    const headers={cookie:"qarjy_account="+first.token,origin};
    await db.user.update({where:{id:first.id},data:{fullName:"=Example"}});
    const exported=await fetch(origin+"/api/profile/export?format=json",{headers});
    assert.equal(exported.status,200);
    const data=(await exported.json()).data;
    assert.equal(data.profile[0].id,first.id);
    assert.equal(data.profile[0].hash,undefined);
    assert.ok(!JSON.stringify(data).includes(other.id));
    assert.equal(data.simAccount[0].cash,resetAccount.data.cash);
    const csv=await fetch(origin+"/api/profile/export?format=csv",{headers});
    assert.equal(csv.status,200);
    assert.match(await csv.text(), /"'=Example"/);
    const separate = await call("/api/market", other);
    assert.equal(separate.data.positions.length, 0);
  } finally {
    await db.adminEvent.deleteMany({ where: { actor: { in: users } } });
    await db.supervision.deleteMany({ where: { studentId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  }
});
