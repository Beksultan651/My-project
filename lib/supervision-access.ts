import type { Prisma } from "./generated/prisma/client.ts";

export async function lockSupervision(tx: Prisma.TransactionClient, adminId: string, studentIds: string[]) {
  if (!studentIds.length) return true;
  const rows = await tx.$queryRaw<{ studentId: string }[]>`
    SELECT "studentId" FROM "Supervision"
    WHERE "adminId" = ${adminId} AND active
      AND "studentId" = ANY(${studentIds}::text[])
    ORDER BY "studentId"
    FOR UPDATE
  `;
  return rows.length === studentIds.length;
}
