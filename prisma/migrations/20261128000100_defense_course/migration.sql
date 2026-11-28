CREATE TYPE "UserRole" AS ENUM ('STUDENT', 'ADMIN');
ALTER TABLE "users"
  ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'STUDENT',
  ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lastSeenAt" TIMESTAMP(3);
UPDATE "users" SET "role" = 'ADMIN' WHERE "isAdmin";
CREATE INDEX "users_role_isDemo_idx" ON "users"("role", "isDemo");
CREATE INDEX "users_lastSeenAt_idx" ON "users"("lastSeenAt");
ALTER TABLE "LearningTask" ADD COLUMN "dueAt" TIMESTAMP(3);

CREATE TABLE "Track" (
  "id" TEXT PRIMARY KEY, "slug" TEXT NOT NULL UNIQUE, "title" JSONB NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0, "isBonus" BOOLEAN NOT NULL DEFAULT false,
  "published" BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE "CourseModule" (
  "id" TEXT PRIMARY KEY, "trackId" TEXT NOT NULL,
  "title" JSONB NOT NULL, "position" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "CourseModule_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "Track"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "Lesson" (
  "id" TEXT PRIMARY KEY, "moduleId" TEXT NOT NULL, "slug" TEXT NOT NULL UNIQUE,
  "title" JSONB NOT NULL, "position" INTEGER NOT NULL DEFAULT 0,
  "contentKk" TEXT NOT NULL, "contentRu" TEXT NOT NULL, "contentEn" TEXT NOT NULL,
  "sourceUrl" TEXT, "lastReviewed" TEXT, "published" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "Lesson_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "CourseModule"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "Quiz" (
  "lessonId" TEXT PRIMARY KEY,
  CONSTRAINT "Quiz_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "QuizQuestion" (
  "id" TEXT PRIMARY KEY, "quizId" TEXT NOT NULL, "position" INTEGER NOT NULL DEFAULT 0,
  "prompt" JSONB NOT NULL, "choices" JSONB NOT NULL, "correct" INTEGER NOT NULL,
  "explanation" JSONB NOT NULL,
  CONSTRAINT "QuizQuestion_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("lessonId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "LessonProgress" (
  "userId" TEXT NOT NULL, "lessonId" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "score" INTEGER NOT NULL,
  CONSTRAINT "LessonProgress_pkey" PRIMARY KEY ("userId", "lessonId"),
  CONSTRAINT "LessonProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LessonProgress_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "CourseModule_trackId_position_idx" ON "CourseModule"("trackId","position");
CREATE INDEX "Lesson_moduleId_position_idx" ON "Lesson"("moduleId","position");
CREATE INDEX "QuizQuestion_quizId_position_idx" ON "QuizQuestion"("quizId","position");
CREATE INDEX "LessonProgress_lessonId_idx" ON "LessonProgress"("lessonId");
