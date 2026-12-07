import { getToken, json, readJson, sameOrigin } from "@/lib/finance-http";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { getPrisma } from "@/lib/prisma";

async function handle(request: Request) {
  if ((request.method !== "GET" || request.headers.has("origin")) && !sameOrigin(request)) return json({}, 403);
  const viewer = await getFinanceAccountDb().session(getToken(request));
  if (!viewer) return json({}, 401);
  const db = getPrisma();
  // Before the additive publication migration, all modules and quizzes were visible.
  // Track and lesson publication checks remain mandatory in both schema versions.
  const columns = await db.$queryRaw<{ table_name: string }[]>`
    SELECT c.relname AS table_name FROM pg_catalog.pg_attribute a
    JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = current_schema() AND a.attname = 'published'
      AND a.attnum > 0 AND NOT a.attisdropped AND c.relname IN ('CourseModule', 'Quiz')
  `;
  const modulePublished = columns.some((column) => column.table_name === "CourseModule");
  const quizPublished = columns.some((column) => column.table_name === "Quiz");
  const visible = { published: true, module: { ...(modulePublished ? { published: true } : {}), track: { published: true } } };
  if (request.method === "GET") {
    const slug = new URL(request.url).searchParams.get("lesson");
    if (slug !== null) {
      if (!/^[a-z0-9-]{1,80}$/.test(slug)) return json({}, 400);
      const lesson = await db.lesson.findFirst({
        where: { slug, ...visible },
        select: {
          slug: true, title: true, contentKk: true, contentRu: true, contentEn: true, sourceUrl: true, lastReviewed: true,
          quiz: { select: { ...(quizPublished ? { published: true } : {}), questions: { orderBy: [{ position: "asc" }, { id: "asc" }], take: 30,
            select: { id: true, prompt: true, choices: true } } } },
        },
      });
      const quiz = lesson?.quiz as ({ published?: boolean; questions: unknown[] } | null | undefined);
      return lesson ? json({ lesson: { ...lesson, quiz: quiz && (!quizPublished || quiz.published) ? { questions: quiz.questions } : null } }) : json({}, 404);
    }
    const [tracks, assignments, admin] = await Promise.all([
      db.track.findMany({
        where: { published: true }, orderBy: [{ position: "asc" }, { slug: "asc" }], take: 30,
        select: { slug: true, title: true, isBonus: true, modules: { where: modulePublished ? { published: true } : {},
          orderBy: [{ position: "asc" }, { id: "asc" }], take: 40,
          select: { id: true, title: true, lessons: {
            where: { published: true }, orderBy: [{ position: "asc" }, { slug: "asc" }], take: 60,
            select: { slug: true, title: true, progress: { where: { userId: viewer.id }, select: { score: true, completedAt: true }, take: 1 } },
          } },
        } },
      }),
      db.learningTask.findMany({ where: { assigneeId: viewer.id, completed: false },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 10, select: { id: true, body: true, dueAt: true } }),
      db.user.findFirst({ where: { id: viewer.id, role: "ADMIN", status: "ACTIVE" }, select: { id: true } }),
    ]);
    return json({ tracks, assignments, canManage: Boolean(admin) });
  }
  const body = await readJson(request, 4096);
  if (!body || Object.keys(body).length !== 2 || typeof body.slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(body.slug) ||
      !Array.isArray(body.answers) || body.answers.length < 1 || body.answers.length > 30 ||
      !body.answers.every(value => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 7)) return json({}, 400);
  const answers = body.answers as number[];
  const lesson = await db.lesson.findFirst({
    where: { slug: body.slug, ...visible, quiz: quizPublished ? { published: true } : { isNot: null } },
    select: { id: true, quiz: { select: { questions: {
      orderBy: [{ position: "asc" }, { id: "asc" }], take: 30,
      select: { id: true, correct: true, explanation: true, choices: true },
    } } } },
  });
  if (!lesson) return json({}, 404);
  const questions = lesson.quiz?.questions ?? [];
  if (questions.length !== answers.length || questions.some((question, index) => {
    const choices = question.choices;
    return !choices || typeof choices !== "object" || Array.isArray(choices) || !Array.isArray(choices.kk) || answers[index] >= choices.kk.length;
  })) return json({}, 400);
  const feedback = questions.map((question, index) => ({ id: question.id, correct: question.correct === answers[index], explanation: question.explanation }));
  const score = Math.floor(100 * feedback.filter(result => result.correct).length / questions.length);
  if (score === 100) {
    await db.$transaction(async tx => {
      await tx.lessonProgress.upsert({
        where: { userId_lessonId: { userId: viewer.id, lessonId: lesson.id } },
        create: { userId: viewer.id, lessonId: lesson.id, score }, update: { score },
      });
      // Preserve the existing dashboard's legacy progress counter.
      if (/^lesson-(?:[1-9]|10)$/.test(body.slug as string)) {
        await tx.ledger.updateMany({
          where: { userId: viewer.id, NOT: { completedLessons: { has: body.slug as string } } },
          data: { completedLessons: { push: body.slug as string }, revision: { increment: 1 } },
        });
      }
    });
  }
  return json({ score, feedback });
}
async function endpoint(request: Request) {
  try { return await handle(request); } catch { return json({ error: "serverUnavailable" }, 503); }
}
export { endpoint as GET, endpoint as POST };
