import assert from "node:assert/strict";
import test from "node:test";
import { emptyData, goalProgress, STORAGE_KEY, totals } from "../lib/finance.ts";
import { applyFinanceAction, contributionGoalId, contributionTransactionId, currencyLedger, savingsCategoryId, withdrawalCategoryId } from "../lib/finance-records.ts";
import { commitFinance, decodeFinance, defaultAccountId, isFinanceData, newFinance } from "../lib/finance-storage.ts";
import { allowAttempt, sameOrigin, sessionCookie } from "../lib/finance-http.ts";

const now = "2026-11-16T12:00:00.000Z";
const fallback = newFinance(now);
const checking = { id: "checking", name: "Карта", type: "card", currency: "KZT", initialBalance: 250000, createdAt: now };
const salary = {
  id: "salary-record", accountId: checking.id, categoryId: "salary", type: "income", amount: 1000000,
  description: "Айлық", date: "2026-11-15", createdAt: now, updatedAt: now,
};
const goal = {
  id: "goal", name: "Жинақ", targetAmount: 50000, savedAmount: 10000,
  deadline: "", createdAt: now, updatedAt: now,
};

function storageWith(raw = null) {
  let value = raw;
  return {
    getItem(key) { assert.equal(key, STORAGE_KEY); return value; },
    setItem(key, next) { assert.equal(key, STORAGE_KEY); value = next; },
  };
}

function save(storage, action, initial = fallback) {
  return commitFinance(storage, initial, now, (data) => applyFinanceAction(data, action));
}

function ok(result) {
  assert.ok("data" in result, JSON.stringify(result));
  assert.equal(isFinanceData(result.data), true);
  return result.data;
}

test("V1 JSON көшірілгенде жазбалар, бюджет, тақырып және сабақтар сақталады", () => {
  const legacy = {
    ...emptyData, theme: "dark", completedLessons: ["lesson-2"], budget: { ...emptyData.budget, income: "1000,50" },
    transactions: [{ id: "old", type: "expense", title: "Жол", date: "2026-10-10", category: "Көлік", amount: 30000 }],
    goals: [{ id: "old-goal", title: "Жолға", target: 100000, saved: 5000, deadline: "2026-01-01" }],
  };
  const storage = storageWith(JSON.stringify(legacy));
  const migrated = decodeFinance(storage.getItem(STORAGE_KEY), now);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.transactions[0].accountId, defaultAccountId);
  assert.equal(migrated.transactions[0].categoryId, "transport");
  assert.equal(migrated.transactions[0].description, "Жол");
  assert.equal(migrated.goals[0].deadline, "2026-01-01");
  assert.equal(goalProgress(migrated.goals[0]), 5);
  const updated = ok(save(storage, { collection: "accounts", next: checking }));
  assert.deepEqual(updated.transactions, migrated.transactions);
  assert.deepEqual(updated.goals, migrated.goals);
  assert.deepEqual(updated.completedLessons, legacy.completedLessons);
  assert.deepEqual(updated.budget, legacy.budget);
  assert.equal(updated.theme, "dark");
  assert.deepEqual(decodeFinance(storage.getItem(STORAGE_KEY), now), updated);
});

test("транзакция қосу, шотқа ауыстыру, түрін өзгерту және өшіру балансты қайта есептейді", () => {
  const storage = storageWith();
  ok(save(storage, { collection: "accounts", next: checking }));
  const getBalance = (data) => {
    const ledger = currencyLedger(data, "KZT");
    return totals(ledger.transactions, ledger.initialBalance);
  };
  let data = ok(save(storage, { collection: "transactions", next: salary }));
  assert.deepEqual(getBalance(data), { income: 1000000, expense: 0, balance: 1250000 });
  const expense = { ...salary, type: "expense", accountId: defaultAccountId, categoryId: "food", amount: 30000 };
  data = ok(save(storage, { collection: "transactions", previous: salary, next: expense }));
  assert.deepEqual(getBalance(data), { income: 0, expense: 30000, balance: 220000 });
  assert.equal(data.transactions[0].id, salary.id);
  data = ok(save(storage, { collection: "transactions", previous: expense, next: null }));
  assert.equal(getBalance(data).balance, 250000);
  assert.deepEqual(decodeFinance(storage.getItem(STORAGE_KEY), now), data);
});

test("шот валютасы мен санат түрін қолданылғанда өзгертуге немесе өшіруге болмайды", () => {
  const storage = storageWith();
  ok(save(storage, { collection: "accounts", next: checking }));
  const data = ok(save(storage, { collection: "transactions", next: salary }));
  const category = data.categories.find(({ id }) => id === salary.categoryId);
  const before = storage.getItem(STORAGE_KEY);
  for (const next of [null, { ...checking, currency: "USD" }]) {
    assert.equal(save(storage, { collection: "accounts", previous: checking, next }).error, "accountInUse");
  }
  for (const next of [null, { ...category, type: "expense" }]) {
    assert.equal(save(storage, { collection: "categories", previous: category, next }).error, "categoryInUse");
  }
  assert.equal(save(storage, { collection: "transactions", next: { ...salary, accountId: "missing" } }).error, "accountRequired");
  assert.equal(save(storage, { collection: "transactions", next: { ...salary, categoryId: "food" } }).error, "categoryRequired");
  assert.equal(storage.getItem(STORAGE_KEY), before);
  const renamed = { ...category, name: "Ай сайынғы кіріс" };
  const edited = ok(save(storage, { collection: "categories", previous: category, next: renamed }));
  assert.equal(edited.transactions[0].categoryId, renamed.id);
});

test("шотты жаңарту, валюталарды бөлу, жинақты өңдеу және пайдаланылмаған жазбаларды өшіру", () => {
  const storage = storageWith();
  ok(save(storage, { collection: "accounts", next: checking }));
  const usd = { ...checking, name: "USD шоты", initialBalance: 12550, currency: "USD" };
  const data = ok(save(storage, { collection: "accounts", previous: checking, next: usd }));
  assert.equal(currencyLedger(data, "USD").initialBalance, 12550);
  assert.equal(currencyLedger(data, "KZT").initialBalance, 0);
  ok(save(storage, { collection: "goals", next: goal }));
  const updated = { ...goal, name: "Жаңа мақсат", targetAmount: 40000, savedAmount: 15000 };
  assert.equal(goalProgress(ok(save(storage, { collection: "goals", previous: goal, next: updated })).goals[0]), 37);
  assert.equal(ok(save(storage, { collection: "goals", previous: updated, next: null })).goals.length, 0);
  assert.equal(ok(save(storage, { collection: "accounts", previous: usd, next: null })).accounts.length, 1);
  const category = { id: "custom", name: "Ойын", type: "expense" };
  ok(save(storage, { collection: "categories", next: category }));
  assert.equal(ok(save(storage, { collection: "categories", previous: category, next: null })).categories.some(({ id }) => id === category.id), false);
});

test("екінші қойындыдағы өзгеріс жоғалмайды, ескірген өңдеу кері қайтарылады", () => {
  const storage = storageWith();
  const before = ok(save(storage, { collection: "accounts", next: checking }));
  const newer = { ...checking, name: "Жаңартылған шот" };
  ok(save(storage, { collection: "accounts", previous: checking, next: newer }));
  const merged = ok(save(storage, { collection: "goals", next: goal }, before));
  assert.equal(merged.accounts.find((item) => item.id === checking.id).name, newer.name);
  assert.equal(save(storage, { collection: "accounts", previous: checking, next: null }, before).error, "recordChanged");
});

test("жарамсыз, кейінгі нұсқалы немесе сақтауға тыйым салынған JSON үстінен жазылмайды", () => {
  for (const raw of ["", "{bad", '{"version":3}', JSON.stringify({ ...fallback, transactions: [salary] })]) {
    const storage = storageWith(raw);
    assert.equal(save(storage, { collection: "goals", next: goal }).error, "storageInvalid");
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  }
  const blocked = { getItem() { throw Error("blocked"); }, setItem() { assert.fail("must not write"); } };
  assert.equal(save(blocked, { collection: "goals", next: goal }).error, "storageBlocked");
  const quota = { getItem() { return null; }, setItem() { throw Error("quota"); } };
  assert.equal(save(quota, { collection: "goals", next: goal }).error, "storageSave");
  const storage = storageWith();
  assert.equal(save(storage, { collection: "accounts", next: { ...checking, initialBalance: -1 } }).error, "formInvalid");
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test("ішкі аударымдар және жинақтан алынған сома айлық кіріс пен шығысқа қосылмайды", () => {
  const recipient = { ...checking, id: "receiving", initialBalance: 0 };
  const goal = { id: "qa-goal", name: "Goal", deadline: "", targetAmount: 20000, savedAmount: 10000, createdAt: now, updatedAt: now };
  const start = { ...fallback, accounts: [checking, recipient], goals: [goal] };
  const date = now.slice(0, 10);
  const transfer = { collection: "transfers", id: "00112233-4455-6677-8899-aabbccddeeff", from: checking.id, to: recipient.id, amount: 10000, date, time: now, label: "Transfer" };
  const moved = ok(applyFinanceAction(start, transfer));
  assert.deepEqual(totals(moved.transactions, checking.initialBalance), { income: 0, expense: 0, balance: checking.initialBalance });
  assert.equal(applyFinanceAction(moved, transfer).error, "recordChanged");
  const withdrawal = { id: contributionTransactionId(goal.id, "qa"), accountId: recipient.id, categoryId: withdrawalCategoryId,
    amount: 5000, type: "income", description: "Withdrawal", date, createdAt: now, updatedAt: now };
  const after = ok(applyFinanceAction(moved, { collection: "contributions", goal, transaction: withdrawal }));
  assert.equal(after.goals[0].savedAmount, 5000);
  assert.deepEqual(totals(after.transactions.filter(row => row.accountId === recipient.id)), { income: 0, expense: 0, balance: 15000 });
  const restored = ok(applyFinanceAction(after, { collection: "transactions", previous: withdrawal, next: null }));
  assert.equal(restored.goals[0].savedAmount, 10000);
  assert.equal(ok(applyFinanceAction(restored, { collection: "transactions", previous: restored.transactions[0], next: null })).transactions.length, 0);
});

test("сұраулар тек өз мекенжайынан қабылданады және HTTPS cookie қорғалады", t => {
  const previous = process.env.QARJY_ORIGIN;
  process.env.QARJY_ORIGIN = "https://finance.example";
  t.after(() => { if (previous === undefined) delete process.env.QARJY_ORIGIN; else process.env.QARJY_ORIGIN = previous; });
  const first = new Request("https://finance.example/api/finance", { headers: { origin: "https://finance.example" } });
  assert.equal(sameOrigin(first), true);
  assert.equal(sameOrigin(new Request(first.url, { headers: { origin: "https://other.example" } })), false);
  assert.match(sessionCookie(first, "example"), /HttpOnly; SameSite=Strict; Max-Age=86400; Secure$/);
  assert.match(sessionCookie(first), /Max-Age=0; Secure$/);
});

test("кіру әрекеттерінің саны шектеледі", () => {
  const key = crypto.randomUUID();
  assert.equal(allowAttempt(key, 2), true);
  assert.equal(allowAttempt(key, 2), true);
  assert.equal(allowAttempt(key, 2), false);
});


test("жинаққа жарна шоттан алынады және өңдеу мен өшіруде сәйкестік сақталады", () => {
  const storage = storageWith();
  ok(save(storage, { collection: "accounts", next: checking }));
  ok(save(storage, { collection: "goals", next: goal }));
  const transfer = { ...salary, id: contributionTransactionId(goal.id, "first"), categoryId: savingsCategoryId,
    type: "expense", amount: 20000, description: "Жинақ: кітап" };
  let data = ok(save(storage, { collection: "contributions", goal, transaction: transfer }));
  assert.equal(contributionGoalId(transfer), goal.id);
  assert.equal(data.goals[0].savedAmount, 30000);
  assert.equal(totals(data.transactions.filter(t => t.accountId === checking.id), checking.initialBalance).balance, 230000);
  assert.equal(data.transactions[0].accountId, checking.id);
  assert.deepEqual(decodeFinance(storage.getItem(STORAGE_KEY), now), data);
  assert.equal(save(storage, { collection: "contributions", goal, transaction: { ...transfer, id: contributionTransactionId(goal.id, "second") } }).error, "recordChanged");
  assert.equal(save(storage, { collection: "goals", previous: data.goals[0], next: { ...data.goals[0], savedAmount: 1000 } }).error, "goalLinkedMinimum");
  const updated = { ...transfer, amount: 30000 };
  data = ok(save(storage, { collection: "transactions", previous: transfer, next: updated }));
  assert.equal(data.goals[0].savedAmount, 40000);
  assert.equal(totals(data.transactions.filter(t => t.accountId === checking.id), checking.initialBalance).balance, 220000);
  data = ok(save(storage, { collection: "transactions", previous: updated, next: null }));
  assert.equal(data.goals[0].savedAmount, 10000);
  assert.equal(totals(data.transactions.filter(t => t.accountId === checking.id), checking.initialBalance).balance, 250000);
});

test("жинақ шот валютасын, қалдықты, мақсат шегін және ескі деректі тексереді", () => {
  const usd = { ...checking, id: "usd", currency: "USD" };
  const small = { ...checking, id: "small", initialBalance: 1000 };
  const initial = { ...fallback, accounts: [...fallback.accounts, checking, usd, small], goals: [goal] };
  const transfer = { ...salary, id: contributionTransactionId(goal.id, "first"), categoryId: savingsCategoryId,
    type: "expense", amount: 20000, description: "Жинақ: кітап" };
  const attempt = (transaction) => applyFinanceAction(initial, { collection: "contributions", goal, transaction });
  assert.equal(attempt({ ...transfer, accountId: "missing" }).error, "accountRequired");
  assert.equal(attempt({ ...transfer, accountId: usd.id }).error, "goalTransferInvalid");
  assert.equal(attempt({ ...transfer, accountId: small.id }).error, "goalAccountInsufficient");
  assert.equal(attempt({ ...transfer, amount: 45000 }).error, "goalOverTarget");
  assert.equal(attempt({ ...transfer, amount: 0 }).error, "formInvalid");
  assert.equal(initial.transactions.length, 0);
  assert.equal(initial.goals[0].savedAmount, 10000);
});

test("ескі ұзын мақсат ID-і сақталады, мақсат жойылса операция жоғалмайды", () => {
  const longGoal = { ...goal, id: "long:" + "а".repeat(90) };
  const initial = { ...fallback, accounts: [...fallback.accounts, checking], goals: [longGoal] };
  const transfer = { ...salary, id: contributionTransactionId(longGoal.id, "unique"), categoryId: savingsCategoryId,
    type: "expense", amount: 20000, description: "Жинақ" };
  assert.equal(contributionGoalId(transfer), longGoal.id);
  let data = ok(applyFinanceAction(initial, { collection: "contributions", goal: longGoal, transaction: transfer }));
  const updatedGoal = data.goals[0];
  data = ok(applyFinanceAction(data, { collection: "goals", previous: updatedGoal, next: null }));
  assert.equal(data.transactions.length, 1);
  assert.equal(applyFinanceAction(data, { collection: "goals", next: longGoal }).error, "recordChanged");
  data = ok(applyFinanceAction(data, { collection: "transactions", previous: transfer, next: null }));
  assert.equal(data.transactions.length, 0);
});


test("жаңа пайдаланушылардың бастапқы деректері бір-бірінен тәуелсіз", () => {
  const first = newFinance(now), second = newFinance(now);
  first.accounts[0].name = "Өзгертілген шот";
  first.categories[0].name = "Өзгертілген санат";
  first.transactions.push(salary);
  first.goals.push(goal);
  first.budget.income = "123";
  assert.notEqual(second.accounts[0].name, first.accounts[0].name);
  assert.notEqual(second.categories[0].name, first.categories[0].name);
  assert.deepEqual(second.transactions, []);
  assert.deepEqual(second.goals, []);
  assert.equal(second.budget.income, "");
});
