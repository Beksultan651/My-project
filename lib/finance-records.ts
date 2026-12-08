import type { Account, Category, FinanceData, SavingsGoal, Transaction } from "../types/finance";

export type FinanceIssue = "recordChanged" | "accountInUse" | "categoryInUse" |
  "accountLimit" | "categoryLimit" | "txLimit" | "goalLimit" |
  "accountRequired" | "categoryRequired" | "formInvalid" |
  "goalAccountInsufficient" | "goalLinkedMinimum" | "goalTransferInvalid" | "goalOverTarget" | "transferEdit";

type Change<T> =
  | { next: T; previous?: T }
  | { next: null; previous: T };

export const savingsCategoryId = "qarjy-savings-contribution";
export const savingsCategoryName = "Жинаққа бөлу";
export const withdrawalCategoryId = "qarjy-savings-withdrawal";
const withdrawalCategoryName = "Жинақтан алу";
const transferOut = "qarjy-transfer-out";
const transferIn = "qarjy-transfer-in";
const contributionPrefix = "qarjy-savings:v1:";

// Existing PostgreSQL transaction IDs are text. The length prefix keeps even
// older, non-UUID goal IDs unambiguous without changing existing database rows.
export function contributionTransactionId(goalId: string, uniqueId: string) {
  return `${contributionPrefix}${goalId.length}:${goalId}:${uniqueId}`;
}

export function contributionGoalId(entry: Pick<Transaction, "id" | "categoryId" | "type">): string | null {
  if (!((entry.type === "expense" && entry.categoryId === savingsCategoryId) ||
      (entry.type === "income" && entry.categoryId === withdrawalCategoryId)) || !entry.id.startsWith(contributionPrefix)) return null;
  const tail = entry.id.slice(contributionPrefix.length);
  const separator = tail.indexOf(":");
  const size = tail.slice(0, separator);
  if (separator < 1 || !/^[1-9]\d{0,2}$/.test(size)) return null;
  const length = Number(size);
  if (length > 100) return null;
  const start = separator + 1;
  const goalId = tail.slice(start, start + length);
  return goalId.length === length && tail[start + length] === ":" && tail.length > start + length + 1 ? goalId : null;
}

export function isSavingsContribution(entry: Pick<Transaction, "type"> & Partial<Pick<Transaction, "id" | "categoryId">>) {
  return !!entry.id && !!entry.categoryId && contributionGoalId({ id: entry.id, categoryId: entry.categoryId, type: entry.type }) !== null;
}

export function transferKey(entry: Pick<Transaction, "type"> & Partial<Pick<Transaction, "id" | "categoryId">>) {
  const key = /^qarjy-transfer:([a-f0-9-]{36}):(in|out)$/i.exec(entry.id ?? "");
  if (!key) return null;
  const incoming = key[2] === "in";
  return entry.type === (incoming ? "income" : "expense") && entry.categoryId === (incoming ? transferIn : transferOut) ? key[1] : null;
}

const signed = (entry: Pick<Transaction, "type" | "amount">) => entry.type === "income" ? BigInt(entry.amount) : -BigInt(entry.amount);
const contributionAmount = (entry: Pick<Transaction, "type" | "amount">) => entry.type === "income" ? -entry.amount : entry.amount;
function accountBalance(data: FinanceData, account: Account, excluding?: string) {
  return data.transactions.filter(row => row.accountId === account.id && row.id !== excluding)
    .reduce((sum, row) => sum + signed(row), BigInt(account.initialBalance));
}

export function validSavingsSnapshot(data: FinanceData) {
  const goals = new Map(data.goals.map(goal => [goal.id, goal]));
  const accounts = new Map(data.accounts.map(account => [account.id, account]));
  const totals = new Map<string, bigint>();
  const transfers = new Map<string, Transaction[]>();
  for (const row of data.transactions) {
    const key = transferKey(row);
    if (key) transfers.set(key, [...transfers.get(key) ?? [], row]);
    const id = contributionGoalId(row);
    if (!id || !goals.has(id)) continue;
    if (accounts.get(row.accountId)?.currency !== "KZT") return false;
    totals.set(id, (totals.get(id) ?? 0n) + BigInt(contributionAmount(row)));
  }
  return data.goals.every(goal => (totals.get(goal.id) ?? 0n) <= BigInt(goal.savedAmount)) &&
    [...transfers.values()].every(([a, b, ...others]) => b && !others.length && a.type !== b.type && a.amount === b.amount &&
      a.accountId !== b.accountId && accounts.get(a.accountId)?.currency === accounts.get(b.accountId)?.currency);
}

export type FinanceAction =
  | ({ collection: "accounts" } & Change<Account>)
  | ({ collection: "categories" } & Change<Category>)
  | ({ collection: "transactions" } & Change<Transaction>)
  | ({ collection: "goals" } & Change<SavingsGoal>)
  | { collection: "transfers"; id: string; from: string; to: string; amount: number; label: string; date: string; time: string }
  | { collection: "contributions"; goal: SavingsGoal; transaction: Transaction };

type ActionResult = { data: FinanceData } | { error: FinanceIssue };

function edit<T extends { id: string }>(
  records: T[], { next, previous }: Change<T>, limit: number, limitError: FinanceIssue,
): { records: T[] } | { error: FinanceIssue } {
  const id = previous?.id ?? next?.id;
  const current = records.find((item) => item.id === id);
  if (previous) {
    if (!current || JSON.stringify(current) !== JSON.stringify(previous)) return { error: "recordChanged" };
    return { records: next ? records.map((item) => item.id === id ? next : item) : records.filter((item) => item.id !== id) };
  }
  if (!next || current) return { error: "recordChanged" };
  if (records.length >= limit) return { error: limitError };
  return { records: [next, ...records] };
}

export function applyFinanceAction(data: FinanceData, action: FinanceAction): ActionResult {
  switch (action.collection) {
    case "accounts": {
      const { previous, next } = action;
      if (previous && next?.currency !== previous.currency &&
          data.transactions.some((entry) => entry.accountId === previous.id)) return { error: "accountInUse" };
      const result = edit<Account>(data.accounts, action, 100, "accountLimit");
      return "error" in result ? result : { data: { ...data, accounts: result.records } };
    }
    case "categories": {
      const { previous, next } = action;
      if (previous && next?.type !== previous.type &&
          data.transactions.some((entry) => entry.categoryId === previous.id)) return { error: "categoryInUse" };
      const result = edit<Category>(data.categories, action, 200, "categoryLimit");
      return "error" in result ? result : { data: { ...data, categories: result.records } };
    }
    case "contributions": {
      const current = data.goals.find((entry) => entry.id === action.goal.id);
      if (!current || JSON.stringify(current) !== JSON.stringify(action.goal)) return { error: "recordChanged" };
      if (contributionGoalId(action.transaction) !== current.id) return { error: "goalTransferInvalid" };
      const { categoryId, type } = action.transaction;
      const category = data.categories.find((entry) => entry.id === categoryId);
      if (category && category.type !== type) return { error: "categoryRequired" };
      if (!category && data.categories.length >= 200) return { error: "categoryLimit" };
      const categories: Category[] = category ? data.categories :
        [{ id: categoryId, name: type === "expense" ? savingsCategoryName : withdrawalCategoryName, type }, ...data.categories];
      return applyFinanceAction({ ...data, categories }, { collection: "transactions", next: action.transaction });
    }
    case "transfers": {
      const from = data.accounts.find(account => account.id === action.from);
      const to = data.accounts.find(account => account.id === action.to);
      if (!from || !to || from.id === to.id || from.currency !== to.currency) return { error: "goalTransferInvalid" };
      if (!/^[a-f0-9-]{36}$/i.test(action.id) || !Number.isSafeInteger(action.amount) || action.amount <= 0) return { error: "formInvalid" };
      if (data.transactions.some(row => transferKey(row) === action.id)) return { error: "recordChanged" };
      if (data.transactions.length > 9998) return { error: "txLimit" };
      if (BigInt(action.amount) > accountBalance(data, from)) return { error: "goalAccountInsufficient" };
      const categories = [...data.categories];
      const newCategories: Category[] = [
        { id: transferOut, name: "Шоттан аудару", type: "expense" }, { id: transferIn, name: "Шотқа аудару", type: "income" },
      ];
      for (const item of newCategories) {
        const existing = categories.find(category => category.id === item.id);
        if (existing && existing.type !== item.type) return { error: "categoryRequired" };
        if (!existing) categories.push(item);
      }
      if (categories.length > 200) return { error: "categoryLimit" };
      const record = { amount: action.amount, date: action.date, description: action.label, createdAt: action.time, updatedAt: action.time };
      return { data: { ...data, categories, transactions: [
        { ...record, id: `qarjy-transfer:${action.id}:out`, accountId: from.id, type: "expense", categoryId: transferOut },
        { ...record, id: `qarjy-transfer:${action.id}:in`, accountId: to.id, type: "income", categoryId: transferIn },
        ...data.transactions,
      ] } };
    }
    case "transactions": {
      const { previous, next } = action;
      const key = previous ? transferKey(previous) : null;
      if (key) {
        if (next) return { error: "transferEdit" };
        const pair = data.transactions.filter(row => transferKey(row) === key);
        if (!pair.some(row => JSON.stringify(row) === JSON.stringify(previous))) return { error: "recordChanged" };
        const deposit = pair.find(row => row.type === "income");
        const account = data.accounts.find(row => row.id === deposit?.accountId);
        if (deposit && account && accountBalance(data, account, deposit.id) < 0n) return { error: "goalAccountInsufficient" };
        return { data: { ...data, transactions: data.transactions.filter(row => transferKey(row) !== key) } };
      }
      if (next) {
        const { accountId, categoryId, type } = next;
        if (!data.accounts.some((entry) => entry.id === accountId)) return { error: "accountRequired" };
        if (!data.categories.some((entry) => entry.id === categoryId && entry.type === type)) return { error: "categoryRequired" };
      }
      const oldGoalId = previous ? contributionGoalId(previous) : null;
      const nextGoalId = next ? contributionGoalId(next) : null;
      const goal = data.goals.find((entry) => entry.id === (oldGoalId ?? nextGoalId));
      if (goal && oldGoalId && next && (nextGoalId !== oldGoalId || next.id !== previous?.id || next.type !== previous?.type)) return { error: "goalTransferInvalid" };
      if (goal && next) {
        const account = data.accounts.find((entry) => entry.id === next.accountId);
        if (!account || account.currency !== "KZT") return { error: "goalTransferInvalid" };
        if (!Number.isSafeInteger(next.amount) || next.amount <= 0) return { error: "formInvalid" };
        const available = accountBalance(data, account, previous?.id);
        if (next.type === "expense" && BigInt(next.amount) > available &&
            !(previous?.accountId === account.id && next.amount <= previous.amount)) return { error: "goalAccountInsufficient" };
      }
      if (oldGoalId && previous?.type === "income") {
        const prior = data.accounts.find(entry => entry.id === previous.accountId);
        const remains = next?.accountId === previous.accountId ? BigInt(next.amount) : 0n;
        if (prior && remains < BigInt(previous.amount) && accountBalance(data, prior, previous.id) + remains < 0n) return { error: "goalAccountInsufficient" };
      }
      const result = edit<Transaction>(data.transactions, action, 10_000, "txLimit");
      if ("error" in result) return result;
      if (!goal) return { data: { ...data, transactions: result.records } };
      const savedAmount = goal.savedAmount + (nextGoalId ? contributionAmount(next!) : 0) - (oldGoalId ? contributionAmount(previous!) : 0);
      if (!Number.isSafeInteger(savedAmount) || savedAmount < 0) return { error: "goalLinkedMinimum" };
      if (savedAmount > goal.targetAmount) return { error: "goalOverTarget" };
      const now = new Date().toISOString();
      const updated = { ...goal, savedAmount, updatedAt: goal.updatedAt > now ? goal.updatedAt : now };
      return { data: { ...data, transactions: result.records, goals: data.goals.map((entry) => entry.id === goal.id ? updated : entry) } };
    }
    case "goals": {
      const { previous, next } = action;
      if (next && !previous && data.transactions.some((entry) => contributionGoalId(entry) === next.id)) return { error: "recordChanged" };
      if (previous && next) {
        const linked = data.transactions.filter((entry) => contributionGoalId(entry) === previous.id)
          .reduce((sum, entry) => sum + contributionAmount(entry), 0);
        if (next.savedAmount < linked) return { error: "goalLinkedMinimum" };
      }
      const result = edit<SavingsGoal>(data.goals, action, 100, "goalLimit");
      return "error" in result ? result : { data: { ...data, goals: result.records } };
    }
  }
}

export function currencyLedger(data: FinanceData, currency: Account["currency"]) {
  const accounts = data.accounts.filter((account) => account.currency === currency);
  const ids = new Set(accounts.map((account) => account.id));
  return {
    initialBalance: accounts.reduce((sum, account) => sum + account.initialBalance, 0),
    transactions: data.transactions.filter((transaction) => ids.has(transaction.accountId)),
  };
}

export function referenceCounts<T>(
  values: readonly T[], keyOf: (value: T) => string,
) {
  const counts = new Map<string, number>();
  for (const value of values) {
    const key = keyOf(value);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
