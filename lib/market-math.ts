export const DAY = 86400000;
export const EPOCH = Date.UTC(2026, 0, 1);
const BPS = 10000n;
const SCALE = 100000000n;
export type Terms = { kind: "STOCK" | "BOND"; basePrice: bigint; seed: number; driftBps: number; swingBps: number; couponBps: number; yieldBps: number; maturityMonth: number };
export const dayAt = (ms: number) => Math.max(0, Math.floor((ms - EPOCH) / DAY));
export const periodAt = (day: number) => Math.floor(Math.max(0, day) / 30);
export const round = (n: bigint, d: bigint) => (n + d / 2n) / d;
export const feeFor = (value: bigint, feeBps: number) => round(value * BigInt(feeBps), BPS);
export const coupon = (face: bigint, bps: number) => round(face * BigInt(bps), BPS * 12n);

export function marketPrice(terms: Terms, day: number, scenario: { stockBps: number; yieldBps: number } = { stockBps: 0, yieldBps: 0 }): bigint {
  if (terms.kind === "STOCK") {
    let hash = Math.imul((terms.seed >>> 0) ^ day ^ 0xa5071111, 0x45d9f3b);
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
    const noise = ((hash ^ (hash >>> 16)) >>> 0) % 2001 - 1000;
    const move = BPS + BigInt(terms.driftBps) * BigInt(day) / 30n + BigInt(noise) * BigInt(terms.swingBps) / 1000n + BigInt(scenario.stockBps);
    return round(terms.basePrice * (move > 500n ? move : 500n), BPS);
  }
  const remaining = terms.maturityMonth - periodAt(day);
  if (remaining <= 0) return 0n;
  const factor = SCALE + round(SCALE * BigInt(Math.max(0, terms.yieldBps + scenario.yieldBps)), BPS * 12n);
  let discount = SCALE, total = 0n;
  for (let i = 1; i <= remaining; i++) {
    discount = round(discount * SCALE, factor);
    total += discount * (coupon(terms.basePrice, terms.couponBps) + (i === remaining ? terms.basePrice : 0n));
  }
  return round(total, SCALE);
}
export function paymentsDue(terms: Terms, settled: number, through: number, quantity: number) {
  const result: { period: number; amount: bigint; principal: boolean }[] = [];
  if (terms.kind !== "BOND" || quantity <= 0) return result;
  for (let period = settled + 1; period <= Math.min(through, terms.maturityMonth); period++) {
    const principal = period === terms.maturityMonth;
    result.push({ period, amount: (coupon(terms.basePrice, terms.couponBps) + (principal ? terms.basePrice : 0n)) * BigInt(quantity), principal });
  }
  return result;
}
