import { contributionGoalId } from "../lib/finance-records.ts";
import type { Transaction as FinanceTransaction } from "../types/finance.ts";
import { database, formatTenge, readOnly } from "./db-readonly.ts";

const userFlag = process.argv.indexOf("--user");
const username = userFlag >= 0 ? process.argv[userFlag + 1]?.trim() : "";
if (!username || username.length > 40) {
  console.error("Қолдану: npm run db:inspect -- --user <username>");
  process.exitCode = 2;
} else {
  let phase = "пайдаланушыны іздеу";
  try {
    const result = await readOnly(async (tx) => {
      const [user] = await tx.$queryRaw<{ id: string; username: string }[]>`SELECT "id", "username" FROM "users" WHERE "username" = ${username} LIMIT 1`;
      if (!user) return null;
      phase = "қаржы және виртуалды жазбаларды оқу";
      const [accounts, categories, transactionCount, latestTransactions, goals, contributionRows, simAccount, simPositions, simOrderCount, latestSimOrders, latestSimPayments, movements] = await Promise.all([
        tx.account.findMany({ where: { userId: user.id }, select: { id: true, name: true, type: true, initialBalance: true, currency: true }, orderBy: { position: "asc" } }),
        tx.category.findMany({ where: { userId: user.id }, select: { id: true, name: true } }),
        tx.transaction.count({ where: { userId: user.id } }),
        tx.transaction.findMany({ where: { userId: user.id }, select: { id: true, accountId: true, categoryId: true, type: true, purpose: true, amount: true, description: true, date: true }, orderBy: [{ date: "desc" }, { position: "asc" }], take: 10 }),
        tx.goal.findMany({ where: { userId: user.id }, select: { id: true, name: true, targetAmount: true, savedAmount: true, deadline: true }, orderBy: { position: "asc" } }),
        tx.transaction.findMany({ where: { userId: user.id, purpose: "savings" }, select: { id: true, accountId: true, categoryId: true, type: true, amount: true, description: true, date: true, goalId: true }, orderBy: [{ date: "desc" }, { position: "asc" }] }),
        tx.simAccount.findUnique({ where: { userId: user.id }, select: { cash: true, startingCash: true } }),
        tx.simPosition.findMany({ where: { userId: user.id }, select: { symbol: true, quantity: true, cost: true, settledPeriod: true, instrument: { select: { name: true, kind: true, sector: true } } }, orderBy: { symbol: "asc" } }),
        tx.simOrder.count({ where: { userId: user.id } }),
        tx.simOrder.findMany({ where: { userId: user.id }, select: { id: true, symbol: true, isBuy: true, quantity: true, price: true, fee: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 10 }),
        tx.simPayment.findMany({ where: { userId: user.id }, select: { symbol: true, period: true, amount: true, principal: true }, orderBy: { period: "desc" }, take: 10 }),
        tx.transaction.groupBy({ by: ["accountId", "type"], where: { userId: user.id }, _sum: { amount: true } }),
      ]);
      const accountNames = new Map(accounts.map((row) => [row.id, row.name]));
      const currencies = new Map(accounts.map((row) => [row.id, row.currency]));
      const balances = new Map(accounts.map((row) => [row.id, row.initialBalance]));
      for (const movement of movements) {
        const amount = movement._sum.amount ?? 0n;
        balances.set(movement.accountId, (balances.get(movement.accountId) ?? 0n) + (movement.type === "income" ? amount : -amount));
      }
      const categoryNames = new Map(categories.map((row) => [row.id, row.name]));
      const goalNames = new Map(goals.map((row) => [row.id, row.name]));
      const linkedContributions = contributionRows.flatMap((row) => {
        const goalId = row.goalId ?? contributionGoalId(row as Pick<FinanceTransaction, "id" | "type" | "categoryId">);
        return goalId ? [{ row, goalId }] : [];
      });
      return { user, accounts, transactionCount, latestTransactions, goals, linkedContributions, accountNames, currencies, balances, categoryNames, goalNames,
        simAccount, simPositions, simOrderCount, latestSimOrders, latestSimPayments };
    });
    phase = "оқылған нәтижені көрсету";

    if (!result) {
      console.error("Мұндай пайдаланушы табылмады.");
      process.exitCode = 1;
    } else {
      console.log(`Пайдаланушы: @${result.user.username}`);
      console.log(`Шоттар: ${result.accounts.length}; транзакциялар: ${result.transactionCount}; жинақ мақсаттары: ${result.goals.length}; мақсатқа байланысқан толықтырулар: ${result.linkedContributions.length}`);
      console.log("\nШоттар:");
      for (const account of result.accounts) console.log(`- ${account.name} (${account.type}, ${account.currency}): бастапқы ${formatTenge(account.initialBalance, account.currency)}, ағымдағы ${formatTenge(result.balances.get(account.id) ?? 0n, account.currency)}`);
      console.log("\nЖинақ мақсаттары:");
      for (const goal of result.goals) console.log(`- ${goal.name}: жиналғаны ${formatTenge(goal.savedAmount)} / ${formatTenge(goal.targetAmount)}; мерзімі ${goal.deadline || "көрсетілмеген"}`);
      console.log("\nСоңғы 10 транзакция:");
      for (const row of result.latestTransactions) {
        const kind = row.purpose === "transfer" ? "аударым" : row.purpose === "savings" ? "жинақ қозғалысы" : row.type === "income" ? "кіріс" : "шығыс";
        console.log(`- ${row.date} · ${kind} · ${formatTenge(row.amount, result.currencies.get(row.accountId))} · ${result.accountNames.get(row.accountId) ?? "шот табылмады"} · ${result.categoryNames.get(row.categoryId) ?? row.categoryId} · ${row.description}`);
      }
      console.log("\nМақсатты толықтыру және одан алу тарихы (соңғы 10):");
      for (const item of result.linkedContributions.slice(0, 10)) {
        console.log(`- ${item.row.date} · ${result.goalNames.get(item.goalId) ?? "мақсат табылмады"} · ${item.row.type === "income" ? "алу" : "толықтыру"} · ${formatTenge(item.row.amount)} · ${result.accountNames.get(item.row.accountId) ?? "шот табылмады"} · ${item.row.description}`);
      }
      console.log("\nВиртуалды портфель (оқу симуляциясы):");
      if (result.simAccount) {
        console.log(`- Бастапқы виртуалды ақша: ${formatTenge(result.simAccount.startingCash)}; қолдағысы: ${formatTenge(result.simAccount.cash)}; тапсырыс саны: ${result.simOrderCount}`);
        for (const position of result.simPositions) console.log(`- ${position.symbol} · ${position.instrument.name} (${position.instrument.kind}, ${position.instrument.sector}) · ${position.quantity} дана · өзіндік құны ${formatTenge(position.cost)} · кезеңі ${position.settledPeriod}`);
        console.log("Соңғы виртуалды тапсырыстар:");
        for (const order of result.latestSimOrders) console.log(`- ${order.createdAt.toISOString().slice(0,10)} · ${order.symbol} · ${order.isBuy ? "сатып алу" : "сату"} · ${order.quantity} дана · баға ${formatTenge(order.price)} · комиссия ${formatTenge(order.fee)}`);
        console.log("Соңғы виртуалды купон/өтеу төлемдері:");
        for (const payment of result.latestSimPayments) console.log(`- ${payment.symbol} · кезең ${payment.period} · ${payment.principal ? "өтеу" : "купон"} · ${formatTenge(payment.amount)}`);
      } else console.log("- Виртуалды портфель әлі жасалмаған.");
      console.log("\nТексеру SELECT режиміндегі транзакцияда орындалды. Пароль хэштері мен сессия токендері оқылмады.");
    }
  } catch (error) {
    const safeError = error as { name?: string; code?: string };
    console.error(`Деректі оқу сәтсіз аяқталды (${safeError.name ?? "қате"}${safeError.code ? `:${safeError.code}` : ""}; кезең: ${typeof phase === "string" ? phase : "белгісіз"}). Құпия параметрлер көрсетілген жоқ.`);
    process.exitCode = 1;
  } finally {
    await database.$disconnect();
  }
}
