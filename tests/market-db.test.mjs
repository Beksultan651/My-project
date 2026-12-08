import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createPrisma } from "../lib/prisma.ts";
import { FinancePostgres } from "../lib/finance-postgres.ts";
import { syncMarket } from "../lib/market-store.ts";
import { dayAt, periodAt, coupon } from "../lib/market-math.ts";

test("virtual orders are idempotent and serialized, and bond coupons settle once", async () => {
  const target = new URL(process.env.TEST_DATABASE_URL);
  assert.equal(target.hostname,"127.0.0.1");
  const db = createPrisma(target.toString());
  const user = await new FinancePostgres(db).register("qa-"+randomUUID(),randomUUID());
  const symbol = "Q" + randomUUID().replaceAll("-","").slice(0,7).toUpperCase();
  try {
    const month=periodAt(dayAt(Date.now()));
    await db.instrument.create({ data: { symbol,name:"Fixture Bond",sector:"Test",kind:"BOND",basePrice:100000n,seed:2,driftBps:0,swingBps:0,couponBps:1200,yieldBps:1200,maturityMonth:month+3 } });
    const order={ id:randomUUID(),symbol,isBuy:true,quantity:1 };
    await Promise.all([db.$transaction(tx=>syncMarket(tx,user.id,order)),db.$transaction(tx=>syncMarket(tx,user.id,order))]);
    assert.equal(await db.simOrder.count({where:{userId:user.id,id:order.id}}),1);
    assert.equal((await db.simPosition.findUniqueOrThrow({where:{userId_symbol:{userId:user.id,symbol}}})).quantity,1);
    const position=await db.simPosition.findUniqueOrThrow({where:{userId_symbol:{userId:user.id,symbol}}});
    await db.simPosition.update({where:{userId_symbol:{userId:user.id,symbol}},data:{settledPeriod:position.settledPeriod-1}});
    const cash=(await db.simAccount.findUniqueOrThrow({where:{userId:user.id}})).cash;
    await Promise.all([db.$transaction(tx=>syncMarket(tx,user.id)),db.$transaction(tx=>syncMarket(tx,user.id))]);
    assert.equal(await db.simPayment.count({where:{userId:user.id,symbol}}),1);
    assert.equal((await db.simAccount.findUniqueOrThrow({where:{userId:user.id}})).cash,cash+coupon(100000n,1200));
    const over={id:randomUUID(),symbol,isBuy:true,quantity:10000};
    const before=(await db.simAccount.findUniqueOrThrow({where:{userId:user.id}})).cash;
    await assert.rejects(db.$transaction(tx=>syncMarket(tx,user.id,over)));
    assert.equal((await db.simAccount.findUniqueOrThrow({where:{userId:user.id}})).cash,before);
    const sell = { id: randomUUID(), symbol, isBuy: false, quantity: 1 };
    const competing = { ...sell, id: randomUUID() };
    const outcomes = await Promise.allSettled([sell, competing].map(order => db.$transaction(tx => syncMarket(tx, user.id, order))));
    assert.equal(outcomes.filter(item => item.status === "fulfilled").length, 1);
    const sale = await db.simOrder.findFirstOrThrow({ where: { userId: user.id, symbol, isBuy: false } });
    await db.$transaction(tx => syncMarket(tx, user.id, { ...sell, id: sale.id }));
    assert.equal(await db.simOrder.count({ where: { userId: user.id, symbol, isBuy: false } }), 1);
    assert.equal(await db.simPosition.count({ where: { userId: user.id, symbol } }), 0);
    assert.equal(sale.realizedPnl, sale.price - sale.fee - position.cost);
    assert.equal((await db.simAccount.findUniqueOrThrow({ where: { userId: user.id } })).cash, before + sale.price - sale.fee);
  } finally {
    await db.user.delete({where:{id:user.id}});
    await db.instrument.delete({where:{symbol}});
    await db.$disconnect();
  }
});
