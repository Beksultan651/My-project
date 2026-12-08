import { contributionGoalId } from "../lib/finance-records.ts";
import type { Transaction as FinanceTransaction } from "../types/finance.ts";
import { Prisma } from "../lib/generated/prisma/client.ts";
import { database, databaseSchema, readOnly } from "./db-readonly.ts";

type ForeignKeyRow = {
  childSchema: string; childTable: string; constraintName: string;
  parentSchema: string; parentTable: string; childColumn: string; parentColumn: string;
  ordinal: number | bigint;
};
// The catalog supplies SQL identifiers, which PostgreSQL parameters cannot represent.
const identifier = (name: string) => Prisma.raw(`"${name.replaceAll('"', '""')}"`);

let phase = "READ ONLY транзакцияны ашу";
try {
  const result = await readOnly(async (tx) => {
    phase = "деректер мен сыртқы кілттерді оқу";
    const [users, demoUsers, accounts, transactions, goals, tracks, modules, lessons, quizzes, questions,
      instruments, simAccounts, scenarios, simSettings, foreignKeys] = await Promise.all([
      tx.user.count(), tx.user.count({ where: { isDemo: true } }),
      tx.account.findMany({ select: { userId: true, id: true, initialBalance: true } }),
      tx.transaction.findMany({ select: { userId: true, id: true, accountId: true, categoryId: true, type: true, amount: true, goalId: true } }),
      tx.goal.findMany({ select: { userId: true, id: true, savedAmount: true } }),
      tx.track.count(), tx.courseModule.count(), tx.lesson.count(), tx.quiz.count(), tx.quizQuestion.count(),
      tx.instrument.count(), tx.simAccount.count(), tx.scenario.count(), tx.simSettings.count(),
      tx.$queryRaw<ForeignKeyRow[]>`
        SELECT child_ns.nspname AS "childSchema", child.relname AS "childTable", fk.conname AS "constraintName",
               parent_ns.nspname AS "parentSchema", parent.relname AS "parentTable",
               child_attr.attname AS "childColumn", parent_attr.attname AS "parentColumn", child_key.ordinality AS "ordinal"
        FROM pg_constraint fk
        JOIN pg_class child ON child.oid = fk.conrelid
        JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
        JOIN pg_class parent ON parent.oid = fk.confrelid
        JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
        CROSS JOIN LATERAL unnest(fk.conkey) WITH ORDINALITY AS child_key(attnum, ordinality)
        JOIN LATERAL unnest(fk.confkey) WITH ORDINALITY AS parent_key(attnum, ordinality) ON parent_key.ordinality = child_key.ordinality
        JOIN pg_attribute child_attr ON child_attr.attrelid = child.oid AND child_attr.attnum = child_key.attnum
        JOIN pg_attribute parent_attr ON parent_attr.attrelid = parent.oid AND parent_attr.attnum = parent_key.attnum
        WHERE fk.contype = 'f' AND child_ns.nspname = ${databaseSchema} AND parent_ns.nspname = ${databaseSchema}
        ORDER BY child.relname, fk.conname, child_key.ordinality
      `,
    ]);

    phase = "баланс пен жинақ жарналарын тексеру";
    const accountKey = (userId: string, id: string) => `${userId}\u0000${id}`;
    const balances = new Map(accounts.map((account) => [accountKey(account.userId, account.id), account.initialBalance]));
    let unknownTransactionTypes = 0;
    let transactionsWithMissingAccount = 0;
    for (const row of transactions) {
      const key = accountKey(row.userId, row.accountId);
      const current = balances.get(key);
      if (current === undefined) { transactionsWithMissingAccount++; continue; }
      if (row.type === "income") balances.set(key, current + row.amount);
      else if (row.type === "expense") balances.set(key, current - row.amount);
      else unknownTransactionTypes++;
    }

    const goalKey = (userId: string, id: string) => `${userId}\u0000${id}`;
    const goalSums = new Map<string, bigint>();
    const goalSet = new Set(goals.map((goal) => goalKey(goal.userId, goal.id)));
    let contributions = 0;
    let contributionsWithoutGoal = 0;
    for (const row of transactions) {
      const goalId = row.goalId ?? contributionGoalId(row as Pick<FinanceTransaction, "id" | "type" | "categoryId">);
      if (!goalId) continue;
      contributions++;
      const key = goalKey(row.userId, goalId);
      if (!goalSet.has(key)) { contributionsWithoutGoal++; continue; }
      goalSums.set(key, (goalSums.get(key) ?? 0n) + (row.type === "income" ? -row.amount : row.amount));
    }
    const overfundedGoalRecords = goals.filter((goal) => (goalSums.get(goalKey(goal.userId, goal.id)) ?? 0n) > goal.savedAmount).length;
    const goalsWithOpeningAmount = goals.filter((goal) => (goal.savedAmount - (goalSums.get(goalKey(goal.userId, goal.id)) ?? 0n)) > 0n).length;

    const grouped = new Map<string, ForeignKeyRow[]>();
    for (const row of foreignKeys) {
      const key = [row.childSchema, row.childTable, row.constraintName, row.parentSchema, row.parentTable].join("\u0000");
      const rows = grouped.get(key) ?? []; rows.push(row); grouped.set(key, rows);
    }
    let orphanRows = 0;
    for (const group of grouped.values()) {
      group.sort((a, b) => Number(a.ordinal) - Number(b.ordinal));
      const first = group[0];
      phase = `${first.childTable} сыртқы кілтін тексеру`;
      const join = Prisma.join(group.map(row => Prisma.sql`c.${identifier(row.childColumn)} = p.${identifier(row.parentColumn)}`), " AND ");
      const notNull = Prisma.join(group.map(row => Prisma.sql`c.${identifier(row.childColumn)} IS NOT NULL`), " AND ");
      const rows = await tx.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*) AS count
        FROM ${identifier(first.childSchema)}.${identifier(first.childTable)} c
        LEFT JOIN ${identifier(first.parentSchema)}.${identifier(first.parentTable)} p ON ${join}
        WHERE ${notNull} AND p.${identifier(first.parentColumn)} IS NULL
      `);
      orphanRows += Number(rows[0]?.count ?? 0n);
    }

    return {
      users, demoUsers, accountCount: accounts.length, transactionCount: transactions.length, goalCount: goals.length,
      derivedAccountBalances: balances.size, unknownTransactionTypes, transactionsWithMissingAccount,
      contributionCount: contributions, contributionsWithoutGoal, overfundedGoalRecords, goalsWithOpeningAmount,
      foreignKeyCount: grouped.size, orphanRows, tracks, modules, lessons, quizzes, questions, instruments, simAccounts, scenarios, simSettings,
    };
  });

  phase = "нәтижені шығару";
  console.log(`Пайдаланушылар: ${result.users} (демо: ${result.demoUsers}).`);
  console.log(`Қаржы деректері: ${result.accountCount} шот, ${result.transactionCount} транзакция, ${result.goalCount} жинақ мақсаты.`);
  console.log(`Шот қалдығы сақталған жеке сан емес: ${result.derivedAccountBalances} шот үшін бастапқы сома + кіріс − шығыс формуласы есептелді.`);
  console.log(`Жинақ толықтырулары: ${result.contributionCount}; байланыссыз мақсат: ${result.contributionsWithoutGoal}; толықтыру сомасы savedAmount-тан асқан мақсат: ${result.overfundedGoalRecords}; бастапқы/бұрын енгізілген қалдығы бар мақсат: ${result.goalsWithOpeningAmount}.`);
  console.log(`Сыртқы кілттер: ${result.foreignKeyCount}; жетім жазбалар: ${result.orphanRows}.`);
  console.log(`Оқу контенті: ${result.tracks} бағыт, ${result.modules} модуль, ${result.lessons} сабақ, ${result.quizzes} тест, ${result.questions} сұрақ; виртуалды құралдар: ${result.instruments}, портфельдер: ${result.simAccounts}, сценарийлер: ${result.scenarios}, нарық баптауы: ${result.simSettings}.`);

  const failures = result.unknownTransactionTypes + result.transactionsWithMissingAccount + result.contributionsWithoutGoal + result.overfundedGoalRecords + result.orphanRows;
  if (failures) {
    console.error("Тексеруде сәйкессіздік бар. Neon-ға өзгеріс енгізілген жоқ.");
    process.exitCode = 1;
  } else {
    console.log("Негізгі байланыстар мен сомалардың шектері дұрыс. Тексеру SELECT режиміндегі транзакцияда өтті; Neon өзгертілген жоқ.");
  }
} catch (error) {
  const safeError = error as { name?: string; code?: string };
  console.error(`Дерекқорды тексеру сәтсіз аяқталды (${safeError.name ?? "қате"}${safeError.code ? `:${safeError.code}` : ""}; кезең: ${typeof phase === "string" ? phase : "белгісіз"}). Құпия параметрлер көрсетілген жоқ.`);
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
