ALTER TABLE "transactions" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'ordinary', ADD COLUMN "goalId" TEXT;

UPDATE "transactions" SET "purpose" = 'savings'
WHERE type = 'expense' AND "categoryId" = 'qarjy-savings-contribution'
  AND starts_with(id, 'qarjy-savings:v1:');

WITH goal_prefixes AS (
    SELECT "userId", id, 'qarjy-savings:v1:' || (char_length(id) + (
        SELECT COUNT(*) FROM regexp_split_to_table(id, '') AS chars(character) WHERE ascii(character) > 65535
    ))::TEXT || ':' || id || ':' AS prefix
    FROM "goals"
)
UPDATE "transactions" AS transaction SET "goalId" = goal.id
FROM goal_prefixes AS goal
WHERE transaction."userId" = goal."userId" AND transaction."purpose" = 'savings'
  AND starts_with(transaction.id, goal.prefix) AND length(transaction.id) > length(goal.prefix);

CREATE INDEX "transactions_userId_date_idx" ON "transactions"("userId", "date");
CREATE INDEX "transactions_userId_goalId_idx" ON "transactions"("userId", "goalId");
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_userId_goalId_fkey"
    FOREIGN KEY ("userId", "goalId") REFERENCES "goals"("userId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
