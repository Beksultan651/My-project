import assert from "node:assert/strict";
import test from "node:test";
import { marketPrice, paymentsDue, feeFor } from "../lib/market-math.ts";
import { allowCatalogRequest, normalizeCatalogQuery, searchKase, searchSnapshot } from "../lib/kase-catalog.ts";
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

test("KASE queries support localized names and strict instrument kinds", () => {
  assert.equal(normalizeCatalogQuery("  Air   Astana  "), "Air Astana");
  assert.equal(normalizeCatalogQuery("a".repeat(65)), null);
  assert.equal(normalizeCatalogQuery("https://example.invalid"), null);
  assert.deepEqual(searchSnapshot("Ақтөбе", "BOND").map(item => item.ticker), ["ABK024_330"]);
  assert.deepEqual(searchSnapshot("air", "STOCK").map(item => item.ticker), ["AIRA"]);
  assert.deepEqual(searchSnapshot("air", "BOND"), []);
  for (let i = 0; i < 45; i++) assert.equal(allowCatalogRequest("test-catalog-student-a", 1), true);
  assert.equal(allowCatalogRequest("test-catalog-student-a", 1), false);
  assert.equal(allowCatalogRequest("test-catalog-student-b", 1), true);
  assert.equal(allowCatalogRequest("test-catalog-student-a", 60002), true);
});

test("KASE catalog falls back after an unavailable or invalid upstream response", async t => {
  const live = process.env.KASE_LIVE_CATALOG;
  try {
    process.env.KASE_LIVE_CATALOG = "true";
    const mock = t.mock.method(globalThis, "fetch", async (target, config) => {
      assert.equal(new URL(target).origin, "https://kase.kz");
      assert.equal(config.redirect, "error");
      return new Response('{"results":[false]}', { status: 200 });
    });
    const result = await searchKase("AIRA", "STOCK");
    assert.equal(result.mode, "snapshot");
    assert.equal(result.items[0].ticker, "AIRA");
    assert.equal(mock.mock.callCount(), 2);
  } finally {
    if (live === undefined) delete process.env.KASE_LIVE_CATALOG;
    else process.env.KASE_LIVE_CATALOG = live;
  }
});
