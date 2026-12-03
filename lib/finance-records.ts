import type { Account, Category, FinanceData, SavingsGoal, Transaction } from "../types/finance";

export type FinanceIssue = "recordChanged" | "accountInUse" | "categoryInUse" |
  "accountLimit" | "categoryLimit" | "txLimit" | "goalLimit" |
  "accountRequired" | "categoryRequired" | "formInvalid" |
  "goalAccountInsufficient" | "goalLinkedMinimum" | "goalTransferInvalid" | "goalOverTarget";

type Change<T> =
  | { next: T; previous?: T }
  | { next: null; previous: T };

export const savingsCategoryId = "qarjy-savings-contribution";
export const savingsCategoryName = "Жинаққа бөлу";
const contributionPrefix = "qarjy-savings:v1:";

// Existing PostgreSQL transaction IDs are text. The length prefix keeps even
// older, non-UUID goal IDs unambiguous without changing existing database rows.
export function contributionTransactionId(goalId: string, uniqueId: string) {
  return `${contributionPrefix}${goalId.length}:${goalId}:${uniqueId}`;
}

export function contributionGoalId(entry: Pick<Transaction, "id" | "categoryId" | "type">): string | null {
  if (entry.type !== "expense" || entry.categoryId !== savingsCategoryId || !entry.id.startsWith(contributionPrefix)) return null;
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

export type FinanceAction =
  | ({ collection: "accounts" } & Change<Account>)
  | ({ collection: "categories" } & Change<Category>)
  | ({ collection: "transactions" } & Change<Transaction>)
  | ({ collection: "goals" } & Change<SavingsGoal>)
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
      const category = data.categories.find((entry) => entry.id === savingsCategoryId);
      if (category && category.type !== "expense") return { error: "categoryRequired" };
      if (!category && data.categories.length >= 200) return { error: "categoryLimit" };
      const categories: Category[] = category ? data.categories :
        [{ id: savingsCategoryId, name: savingsCategoryName, type: "expense" }, ...data.categories];
      return applyFinanceAction({ ...data, categories }, { collection: "transactions", next: action.transaction });
    }
    case "transactions": {
      const { previous, next } = action;
      if (next) {
        const { accountId, categoryId, type } = next;
        if (!data.accounts.some((entry) => entry.id === accountId)) return { error: "accountRequired" };
        if (!data.categories.some((entry) => entry.id === categoryId && entry.type === type)) return { error: "categoryRequired" };
      }
      const oldGoalId = previous ? contributionGoalId(previous) : null;
      const nextGoalId = next ? contributionGoalId(next) : null;
      const goal = data.goals.find((entry) => entry.id === (oldGoalId ?? nextGoalId));
      if (goal && oldGoalId && next && (nextGoalId !== oldGoalId || next.id !== previous?.id)) return { error: "goalTransferInvalid" };
      if (goal && next) {
        const account = data.accounts.find((entry) => entry.id === next.accountId);
        if (!account || account.currency !== "KZT") return { error: "goalTransferInvalid" };
        if (!Number.isSafeInteger(next.amount) || next.amount <= 0) return { error: "formInvalid" };
        const balance = data.transactions.filter((entry) => entry.accountId === account.id)
          .reduce((sum, entry) => sum + (entry.type === "income" ? entry.amount : -entry.amount), account.initialBalance);
        const available = balance + (previous?.accountId === account.id ? previous.amount : 0);
        if (next.amount > available && !(previous?.accountId === account.id && next.amount <= previous.amount)) return { error: "goalAccountInsufficient" };
      }
      const result = edit<Transaction>(data.transactions, action, 10_000, "txLimit");
      if ("error" in result) return result;
      if (!goal) return { data: { ...data, transactions: result.records } };
      const savedAmount = goal.savedAmount + (nextGoalId ? next!.amount : 0) - (oldGoalId ? previous!.amount : 0);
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
          .reduce((sum, entry) => sum + entry.amount, 0);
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
