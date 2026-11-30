/** Round a non-negative rational value to the nearest integer, with halves rounded up. */
function roundRatio(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

/** Express a non-negative JavaScript rate as the exact decimal fraction supplied to the calculator. */
function decimalFraction(value: number): { numerator: bigint; denominator: bigint } {
  const [coefficient, exponent = "0"] = value.toString().toLowerCase().split("e");
  const [whole, fraction = ""] = coefficient.split(".");
  const digits = BigInt(whole + fraction);
  const shift = Number(exponent) - fraction.length;
  return shift >= 0
    ? { numerator: digits * 10n ** BigInt(shift), denominator: 1n }
    : { numerator: digits, denominator: 10n ** BigInt(-shift) };
}

/** Estimate purchasing power using a fixed-point twelfth root of the annual price index. */
function adjustForInflation(balance: bigint, inflation: number, months: number): bigint {
  const { numerator, denominator } = decimalFraction(inflation);
  if (numerator === 0n) return balance;
  const base = 100n * denominator;
  if (months % 12 === 0) {
    const years = BigInt(months / 12);
    return roundRatio(balance * base ** years, (base + numerator) ** years);
  }
  const scale = 10n ** 24n;
  const target = (base + numerator) * scale ** 12n / base;
  let low = scale;
  let high = 2n * scale;
  while (high - low > 1n) {
    const midpoint = (low + high) / 2n;
    if (midpoint ** 12n <= target) low = midpoint;
    else high = midpoint;
  }
  const periods = BigInt(months);
  return roundRatio(balance * scale ** periods, low ** periods);
}

/** Monthly compounding, with contributions at the end of each month. Amounts are in тиын. */
export function deposit(initial: number, contribution: number, apr: number, inflation: number, months: number) {
  if (![initial, contribution].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000_000)
    || ![apr, inflation].every(n => Number.isFinite(n) && n >= 0 && n <= 50)
    || !Number.isInteger(months) || months < 1 || months > 120) return null;

  const rate = decimalFraction(apr);
  const contributionMinor = BigInt(contribution);
  let balanceMinor = BigInt(initial);
  const history = [initial];
  for (let i = 0; i < months; i++) {
    balanceMinor += roundRatio(balanceMinor * rate.numerator, 1200n * rate.denominator) + contributionMinor;
    if (balanceMinor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    history.push(Number(balanceMinor));
  }
  const paid = BigInt(initial) + contributionMinor * BigInt(months);
  return {
    balance: Number(balanceMinor),
    history,
    interest: Number(balanceMinor - paid),
    purchasingPower: Number(adjustForInflation(balanceMinor, inflation, months)),
  };
}

export const scenarios = ["positive", "neutral", "negative"] as const;
export type Scenario = typeof scenarios[number];

// Fictional monthly changes in basis points, repeated for longer exercises.
const changes = {
  positive: { stock: [180, -90, 220, 80, 140, -35], bond: [40, 25, -15, 35, 45, 30] },
  neutral: { stock: [-140, 135, 90, -85, 110, -105], bond: [15, 5, -20, 10, 15, 0] },
  negative: { stock: [-300, 120, -235, 75, -185, -50], bond: [-40, 15, -60, 25, -20, 10] },
};

export function investmentScenario(initial: number, contribution: number, stocksPercent: number, months: number, scenario: Scenario) {
  if (![initial, contribution].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000_000) ||
      !Number.isInteger(stocksPercent) || stocksPercent < 0 || stocksPercent > 100 ||
      !Number.isInteger(months) || months < 1 || months > 120 || !scenarios.includes(scenario)) return null;

  const rates = changes[scenario];
  const initialMinor = BigInt(initial);
  const contributionMinor = BigInt(contribution);
  let stocks = roundRatio(initialMinor * BigInt(stocksPercent), 100n);
  let bonds = initialMinor - stocks;
  const stocksContribution = roundRatio(contributionMinor * BigInt(stocksPercent), 100n);
  const history = [initial];
  for (let i = 0; i < months; i++) {
    const index = i % rates.stock.length;
    stocks = roundRatio(stocks * (10_000n + BigInt(rates.stock[index])), 10_000n) + stocksContribution;
    bonds = roundRatio(bonds * (10_000n + BigInt(rates.bond[index])), 10_000n) + (contributionMinor - stocksContribution);
    if (stocks + bonds > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    history.push(Number(stocks + bonds));
  }
  const balance = stocks + bonds;
  const paid = initialMinor + contributionMinor * BigInt(months);
  return { balance: Number(balance), paid: Number(paid), profit: Number(balance - paid), stocks: Number(stocks), bonds: Number(bonds), history };
}
