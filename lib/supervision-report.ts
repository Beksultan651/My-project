import type { Prisma } from "./generated/prisma/client.ts";
import { csvDocument } from "./csv.ts";

export async function createSupervisionReport(tx: Prisma.TransactionClient, actor: string, ids: string[]) {
  const users = await tx.user.findMany({
    where: { id: { in: ids }, role: "STUDENT" },
    orderBy: { username: "asc" },
    select: { id: true, username: true },
  });
  const grants = await tx.virtualGrant.groupBy({
    by: ["studentId"],
    where: { adminId: actor, studentId: { in: ids } },
    _sum: { amount: true },
  });
  const expenses = await tx.transaction.groupBy({
    by: ["userId"],
    where: { userId: { in: ids }, type: "expense", purpose: "ordinary", account: { currency: "KZT" } },
    _sum: { amount: true },
  });
  const allocations = new Map(grants.map((row) => [row.studentId, row._sum.amount]));
  const spending = new Map(expenses.map((row) => [row.userId, row._sum.amount]));
  return csvDocument([
    ["Пайдаланушы", "Бөлінді (₸)", "Шығын (₸)", "Қалдық (₸)"],
    ...users.map(({ id, username }) => {
      const granted = allocations.get(id) ?? BigInt(0);
      const spent = spending.get(id) ?? BigInt(0);
      return [username, granted, spent, granted - spent];
    }),
  ]);
}
