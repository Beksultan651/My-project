INSERT INTO "LessonProgress" ("userId", "lessonId", "score")
SELECT ledger."userId", lesson.id, 100
FROM ledgers ledger
CROSS JOIN LATERAL unnest(ledger."completedLessons") AS completion(slug)
JOIN LATERAL (
    SELECT id FROM "Lesson" WHERE id = completion.slug OR slug = completion.slug
    ORDER BY (id = completion.slug) DESC LIMIT 1
) lesson ON true
ON CONFLICT ("userId", "lessonId") DO NOTHING;
