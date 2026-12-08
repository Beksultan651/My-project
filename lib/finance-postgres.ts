import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { derive, dummySalt, SESSION_SECONDS, tokenHash, type FinanceUser } from "./finance-credentials.ts";
import { emptyData, parseMoney } from "./finance.ts";
import { isFinanceData } from "./finance-storage.ts";
import { contributionGoalId, transferKey, validSavingsSnapshot } from "./finance-records.ts";
import type { FinanceData } from "../types/finance";
import type { Prisma, PrismaClient } from "./generated/prisma/client.ts";
import { getPrisma } from "./prisma.ts";

type DbTransaction = Prisma.TransactionClient;
type Owned = { userId: string; position: number };

function ordered<T, U>(userId: string, rows: T[], map: (row: T) => U): (U & Owned)[] {
  return rows.map((row, position) => ({ ...map(row), userId, position }));
}

export async function writeLedgerRows(tx: DbTransaction, userId: string, data: FinanceData) {
  // The caller holds the ledger row lock throughout the snapshot replacement.
  await tx.transaction.deleteMany({ where: { userId } });
  await tx.account.deleteMany({ where: { userId } });
  await tx.category.deleteMany({ where: { userId } });
  await tx.goal.deleteMany({ where: { userId } });
  await tx.account.createMany({ data: ordered(userId, data.accounts, ({ id, name, type, initialBalance, currency, createdAt }) => ({
    id, name, type, initialBalance: BigInt(initialBalance), currency, createdAt,
  })) });
  await tx.category.createMany({ data: ordered(userId, data.categories, ({ id, name, type }) => ({ id, name, type })) });
  await tx.goal.createMany({ data: ordered(userId, data.goals, ({ id, name, targetAmount, savedAmount, deadline, createdAt, updatedAt }) => ({
    id, name, targetAmount: BigInt(targetAmount), savedAmount: BigInt(savedAmount), deadline, createdAt, updatedAt,
  })) });
  const goals = new Set(data.goals.map(goal => goal.id));
  await tx.transaction.createMany({ data: ordered(userId, data.transactions, row => {
    const goal = contributionGoalId(row);
    const { id, accountId, categoryId, type, amount, description, date, createdAt, updatedAt } = row;
    return { id, accountId, categoryId, type, amount: BigInt(amount), description, date, createdAt, updatedAt,
      purpose: goal ? "savings" : transferKey(row) ? "transfer" : "ordinary", goalId: goal && goals.has(goal) ? goal : null,
    };
  }) });
  const cents = (value: string) => {
    const parsed = parseMoney(value);
    return parsed === null ? null : BigInt(parsed);
  };
  const budget = {
    input: data.budget,
    income: cents(data.budget.income), housing: cents(data.budget.housing),
    food: cents(data.budget.food), transport: cents(data.budget.transport), other: cents(data.budget.other),
  };
  await tx.budget.upsert({ where: { userId }, create: { userId, ...budget }, update: budget });
}

async function validNewOutflows(tx: DbTransaction, userId: string, data: FinanceData, hasLedger: boolean) {
  const movements = data.transactions.filter(row => row.type === "expense" && (contributionGoalId(row) || transferKey(row)));
  if (!movements.length) return true;
  const previous = hasLedger ? await tx.transaction.findMany({ where: { userId, id: { in: movements.map(row => row.id) } },
    select: { id: true, accountId: true, amount: true, purpose: true },
  }) : [];
  const old = new Map(previous.map(row => [row.id, row]));
  const touched = new Set(movements.filter(row => {
    const prior = old.get(row.id);
    return !prior || prior.purpose === "ordinary" || prior.accountId !== row.accountId || prior.amount < BigInt(row.amount);
  }).map(row => row.accountId));
  const balances = new Map(data.accounts.filter(row => touched.has(row.id)).map(row => [row.id, BigInt(row.initialBalance)]));
  for (const row of data.transactions) {
    const value = balances.get(row.accountId);
    if (value !== undefined) balances.set(row.accountId, value + (row.type === "income" ? BigInt(row.amount) : -BigInt(row.amount)));
  }
  return [...balances.values()].every(value => value >= 0n);
}

async function createLedger(tx: DbTransaction, userId: string, data: FinanceData, revision = 1) {
  const result = await tx.ledger.createMany({
    data: { userId, revision, theme: data.theme, completedLessons: data.completedLessons },
    skipDuplicates: true,
  });
  if (result.count !== 1) return false;
  await writeLedgerRows(tx, userId, data);
  return true;
}

function unowned<T extends Owned>({ userId, position, ...row }: T) {
  void userId;
  void position;
  return row;
}

export class FinancePostgres {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient) {
    this.db = db;
  }

  async register(username: string, password: string) {
    const salt = randomBytes(16).toString("hex");
    const digest = await derive(password, salt);
    const id = randomUUID();
    const { count } = await this.db.user.createMany({
      data: { id, username, salt, hash: digest.toString("hex"), createdAt: new Date() }, skipDuplicates: true,
    });
    return count ? { id, username } : null;
  }

  async registerAndSignIn(username: string, password: string, previousToken?: string) {
    const salt = randomBytes(16).toString("hex");
    const hash = (await derive(password, salt)).toString("hex");
    const token = randomBytes(32).toString("base64url");
    const id = randomUUID();
    return this.db.$transaction(async tx => {
      const now = new Date();
      const { count } = await tx.user.createMany({
        data: { id, username, salt, hash, createdAt: now, lastSeenAt: now }, skipDuplicates: true,
      });
      if (!count) return null;
      if (previousToken && /^[\w-]{43}$/.test(previousToken)) {
        await tx.session.deleteMany({ where: { tokenHash: tokenHash(previousToken) } });
      }
      await tx.session.create({ data: { tokenHash: tokenHash(token), userId: id, expires: BigInt(now.getTime() + SESSION_SECONDS * 1000) } });
      return { user: { id, username }, token };
    });
  }

  private async verifyLogin(username: string, password: string) {
    const row = await this.db.user.findUnique({
      where: { username }, select: { id: true, username: true, salt: true, hash: true, status: true, isDemo: true },
    });
    const digest = await derive(password, row?.salt ?? dummySalt);
    const expected = row ? Buffer.from(row.hash, "hex") : Buffer.alloc(64);
    return expected.length === digest.length && timingSafeEqual(digest, expected) ? row : null;
  }

  async login(username: string, password: string): Promise<FinanceUser | null> {
    const row = await this.verifyLogin(username, password);
    return row ? { id: row.id, username: row.username } : null;
  }

  async signIn(username: string, password: string, previousToken?: string) {
    const row = await this.verifyLogin(username, password);
    if (!row) return { error: "authInvalid", status: 401 } as const;
    if (row.status !== "ACTIVE" || row.isDemo) return { error: "accountInactive", status: 403 } as const;
    const token = await this.createSession(row.id, previousToken, row.hash);
    return { user: { id: row.id, username: row.username }, token };
  }

  async createSession(userId: string, previousToken?: string, verifiedHash?: string) {
    const token = randomBytes(32).toString("base64url");
    const now = Date.now();
    const created = await this.db.$transaction(async tx => {
      const [active] = await tx.$queryRaw<{ hash: string }[]>`SELECT hash FROM users WHERE id = ${userId} AND status = 'ACTIVE' AND NOT "isDemo" FOR UPDATE`;
      if (!active || (verifiedHash !== undefined && active.hash !== verifiedHash)) return false;
      await tx.user.update({ where: { id: userId }, data: { lastSeenAt: new Date(now) } });
      await tx.session.deleteMany({ where: { userId, expires: { lte: BigInt(now) } } });
      if (previousToken && /^[\w-]{43}$/.test(previousToken)) {
        await tx.session.deleteMany({ where: { tokenHash: tokenHash(previousToken) } });
      }
      await tx.session.create({ data: { tokenHash: tokenHash(token), userId, expires: BigInt(now + SESSION_SECONDS * 1000) } });
      return true;
    });
    if (!created) throw new Error("Inactive account");
    return token;
  }

  async session(token?: string): Promise<FinanceUser | null> {
    if (!token || !/^[\w-]{43}$/.test(token)) return null;
    const row = await this.db.session.findUnique({
      where: { tokenHash: tokenHash(token), expires: { gt: BigInt(Date.now()) }, user: { status: "ACTIVE", isDemo: false } },
      select: { user: { select: { id: true, username: true } } },
    });
    return row?.user ?? null;
  }

  async logout(token?: string) {
    if (token && /^[\w-]{43}$/.test(token)) {
      await this.db.session.deleteMany({ where: { tokenHash: tokenHash(token) } });
    }
  }

  async read(userId: string): Promise<{ version: number; data: FinanceData | null }> {
    const orderBy = { position: "asc" } as const;
    const ledger = await this.db.$transaction(tx => tx.ledger.findUnique({
      where: { userId },
      include: { accounts: { orderBy }, categories: { orderBy }, transactions: {
        orderBy,
        // Only read fields used by the finance snapshot. Older databases may not
        // have the separate purpose/goalId columns until the migration is run.
        select: { userId: true, position: true, id: true, accountId: true, categoryId: true,
          type: true, amount: true, description: true, date: true, createdAt: true, updatedAt: true },
      }, goals: { orderBy }, budget: true },
    }), { isolationLevel: "RepeatableRead" });
    if (!ledger) return { version: 0, data: null };

    const data = {
      version: 2,
      accounts: ledger.accounts.map(row => ({ ...unowned(row), initialBalance: Number(row.initialBalance) })),
      categories: ledger.categories.map(unowned),
      transactions: ledger.transactions.map(row => ({ ...unowned(row), amount: Number(row.amount) })),
      goals: ledger.goals.map(row => ({ ...unowned(row), targetAmount: Number(row.targetAmount), savedAmount: Number(row.savedAmount) })),
      completedLessons: ledger.completedLessons, theme: ledger.theme,
      // Budgets were optional in the first PostgreSQL schema. Treat a missing
      // row as the empty budget so old accounts can still open after login.
      budget: ledger.budget?.input ?? emptyData.budget,
    };
    if (!isFinanceData(data)) throw new Error("Invalid stored finance snapshot");
    return { version: ledger.revision, data };
  }

  async save(userId: string, revision: number, data: FinanceData) {
    if (!validSavingsSnapshot(data)) return false;
    return this.db.$transaction(async tx => {
      if (revision === 0) return await validNewOutflows(tx, userId, data, false) && createLedger(tx, userId, data);
      const [current] = await tx.$queryRaw<{ revision: number }[]>`SELECT revision FROM ledgers WHERE "userId" = ${userId} FOR UPDATE`;
      if (current?.revision !== revision || !await validNewOutflows(tx, userId, data, true)) return false;
      const result = await tx.ledger.updateMany({
        where: { userId, revision },
        data: { revision: { increment: 1 }, theme: data.theme, completedLessons: data.completedLessons },
      });
      if (result.count !== 1) return false;
      await writeLedgerRows(tx, userId, data);
      return true;
    }, { isolationLevel: "ReadCommitted", timeout: 30000 });
  }

}

export function getFinanceAccountDb() {
  return new FinancePostgres(getPrisma());
}
