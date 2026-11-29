import assert from "node:assert/strict";
import test from "node:test";
import { marketPrice, paymentsDue, feeFor } from "../lib/market-math.ts";
const stock={kind:"STOCK",basePrice:10000n,seed:42,driftBps:1,swingBps:30,couponBps:0,yieldBps:0,maturityMonth:0};
const bond={...stock,kind:"BOND",basePrice:100000n,couponBps:1200,yieldBps:1200,maturityMonth:12};
test("market pricing is deterministic and scenario responsive",()=>{
 assert.equal(marketPrice(stock,7),marketPrice(stock,7));
 assert.ok(marketPrice(stock,7,{stockBps:-1000,yieldBps:0})<marketPrice(stock,7));
 assert.ok(marketPrice(bond,0)>99000n&&marketPrice(bond,0)<101000n);
 assert.equal(marketPrice(bond,360),0n);
 assert.equal(feeFor(100000n,25),250n);
});
test("coupon schedule includes principal exactly at maturity",()=>{
 const due=paymentsDue(bond,10,12,2);
 assert.deepEqual(due,[{period:11,amount:2000n,principal:false},{period:12,amount:202000n,principal:true}]);
 assert.deepEqual(paymentsDue(bond,12,20,2),[]);
});
