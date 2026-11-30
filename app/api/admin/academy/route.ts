import { randomUUID } from "node:crypto";
import { getToken, json, readJson, sameOrigin } from "@/lib/finance-http";
import { getFinanceAccountDb } from "@/lib/finance-postgres";
import { getPrisma } from "@/lib/prisma";

const slugPattern = /^[a-z0-9-]{1,80}$/;
const languageKeys = ["kk", "ru", "en"] as const;
type Text = Record<typeof languageKeys[number], string>;

function translations(value: unknown, max: number): value is Text {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 3) return false;
  return languageKeys.every(key => {
    const text = (value as Partial<Text>)[key];
    return typeof text === "string" && text.trim().length > 0 && text.length <= max;
  });
}

async function handle(request: Request) {
  if ((request.method !== "GET" || request.headers.has("origin")) && !sameOrigin(request)) return json({}, 403);
  const viewer = await getFinanceAccountDb().session(getToken(request));
  if (!viewer) return json({}, 401);
  const db = getPrisma();
  if (!await db.user.count({ where: { id: viewer.id, role: "ADMIN", status: "ACTIVE" } })) return json({}, 403);

  if (request.method === "GET") {
    const tracks = await db.track.findMany({
      orderBy: [{ position: "asc" }, { slug: "asc" }], take: 30,
      include: { modules: {
        orderBy: [{ position: "asc" }, { id: "asc" }], take: 40,
        include: { lessons: { orderBy: [{ position: "asc" }, { slug: "asc" }], take: 60,
          include: { quiz: { include: { questions: { orderBy: [{ position: "asc" }, { id: "asc" }], take: 30 } } } },
        } },
      } },
    });
    return json({ tracks });
  }

  const body = await readJson(request, 131072);
  if(request.method==="PATCH"){
    if(!body || Object.keys(body).length!==3 || typeof body.id!=="string" || !body.id || body.id.length>100 ||
      typeof body.published!=="boolean" || !["module","quiz"].includes(String(body.kind))) return json({},400);
    const {id,published}=body;
    return db.$transaction(async tx=>{
      if(body.kind==="module") await tx.courseModule.update({where:{id},data:{published}});
      else await tx.quiz.update({where:{lessonId:id},data:{published}});
      await tx.adminEvent.create({data:{actor:viewer.id,student:"",action:"academy."+body.kind+(published?".publish":".unpublish"),reference:id}});
      return json({id,published});
    });
  }
  if (body?.kind === "question" && (request.method === "PUT" || request.method === "DELETE")) {
    const { lessonId, id } = body;
    if (typeof lessonId !== "string" || !lessonId || lessonId.length > 100 ||
        (id !== undefined && (typeof id !== "string" || !id || id.length > 110))) return json({}, 400);
    return db.$transaction(async tx => {
      const locked = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Lesson" WHERE id = ${lessonId} FOR UPDATE`;
      if (!locked.length) return json({}, 404);
      const existing = id ? await tx.quizQuestion.findFirst({ where: { id, quizId: lessonId } }) : null;
      if (id && !existing) return json({}, 404);
      let reference = existing?.id ?? randomUUID();
      if (request.method === "DELETE") {
        if (!existing || Object.keys(body).some(k => !["kind","lessonId","id"].includes(k))) return json({}, 400);
        if (await tx.lessonProgress.count({where:{lessonId}})) return json({},409);
        await tx.quizQuestion.delete({where:{id: existing.id}});
        if (!await tx.quizQuestion.count({where:{quizId: lessonId}})) await tx.quiz.delete({where:{lessonId}});
      } else {
        const { prompt, explanation, choices, correct, position } = body;
        if (Object.keys(body).some(k => !["kind","lessonId","id","prompt","explanation","choices","correct","position"].includes(k)) ||
            !translations(prompt,500) || !translations(explanation,1000) || !Array.isArray(choices) ||
            choices.length < 2 || choices.length > 8 || !choices.every(v => translations(v,200)) ||
            typeof correct !== "number" || !Number.isInteger(correct) || correct < 0 || correct >= choices.length ||
            typeof position !== "number" || !Number.isInteger(position) || position < 0 || position > 10000) return json({},400);
        if (!existing && await tx.quizQuestion.count({where:{quizId:lessonId}}) >= 30) return json({},409);
        const data = { prompt, explanation, correct, position,
          choices: Object.fromEntries(languageKeys.map(lang=>[lang,choices.map(v=>v[lang])])) };
        if (existing) await tx.quizQuestion.update({where:{id:existing.id},data});
        else {
          await tx.quiz.upsert({where:{lessonId},create:{lessonId},update:{}});
          const saved = await tx.quizQuestion.create({data:{...data, quizId:lessonId, id:reference}});
          reference = saved.id;
        }
      }
      await tx.adminEvent.create({data:{actor:viewer.id,student:"",action:"academy.question."+request.method.toLowerCase(),reference}});
      return json({id:reference},request.method==="PUT" && !existing ? 201 : 200);
    });
  }
  if (request.method === "DELETE") {
    if (!body || Object.keys(body).length !== 2 || !["track", "module", "lesson", "quiz"].includes(String(body.kind)) ||
        typeof body.id !== "string" || !body.id || body.id.length > 100) return json({}, 400);
    const kind = String(body.kind), id = body.id;
    return db.$transaction(async tx => {
      if (kind === "track") {
        if (await tx.courseModule.count({ where: { trackId: id } })) return json({}, 409);
        await tx.track.delete({ where: { id } });
      } else if (kind === "module") {
        if (await tx.lesson.count({ where: { moduleId: id } })) return json({}, 409);
        await tx.courseModule.delete({ where: { id } });
      } else {
        if (await tx.lessonProgress.count({ where: { lessonId: id } })) return json({}, 409);
        if (kind === "quiz" && !await tx.quiz.findUnique({ where: { lessonId: id } })) return json({}, 404);
        if (kind === "lesson" && !await tx.lesson.findUnique({ where: { id } })) return json({}, 404);
        await tx.quizQuestion.deleteMany({ where: { quizId: id } });
        await tx.quiz.deleteMany({ where: { lessonId: id } });
        if (kind === "lesson") await tx.lesson.delete({ where: { id } });
      }
      await tx.adminEvent.create({ data: { actor: viewer.id, student: "", action: "academy." + kind + ".delete", reference: id } });
      return json({ id });
    });
  }
  if (request.method !== "POST" || !body || !["track", "module", "lesson"].some(kind => kind === body.kind) ||
      !translations(body.title, 120) || !Number.isInteger(body.position) || Number(body.position) < 0 ||
      Number(body.position) > 10000 || (body.id !== undefined && (typeof body.id !== "string" || body.id.length > 100))) return json({}, 400);
  const id = typeof body.id === "string" ? body.id : randomUUID();
  const common = { title: body.title, position: Number(body.position) };
  return db.$transaction(async tx => {
    let reference = id;
    switch (body.kind) {
      case "track": {
        if (!Object.keys(body).every(key => ["kind","id","title","position","slug","isBonus","published"].includes(key)) ||
            typeof body.slug !== "string" || !slugPattern.test(body.slug) || typeof body.isBonus !== "boolean" || typeof body.published !== "boolean") return json({}, 400);
        const data = { ...common, slug: body.slug, isBonus: body.isBonus, published: body.published };
        if (body.id) await tx.track.update({ where: { id }, data });
        else await tx.track.create({ data: { ...data, id } });
        break;
      }
      case "module": {
        if (!Object.keys(body).every(key => ["kind","id","title","position","trackId"].includes(key)) ||
            typeof body.trackId !== "string" || !body.trackId || body.trackId.length > 100) return json({}, 400);
        const data = { ...common, trackId: body.trackId };
        if (body.id) await tx.courseModule.update({ where: { id }, data });
        else await tx.courseModule.create({ data: { ...data, id } });
        break;
      }
      case "lesson": {
        if (!Object.keys(body).every(key => ["kind","id","title","position","moduleId","slug","published","content","sourceUrl","lastReviewed","quiz"].includes(key)) ||
            typeof body.moduleId !== "string" || !body.moduleId || body.moduleId.length > 100 ||
            typeof body.slug !== "string" || !slugPattern.test(body.slug) || typeof body.published !== "boolean" ||
            !translations(body.content, 12000) || typeof body.sourceUrl !== "string" || typeof body.lastReviewed !== "string") return json({}, 400);
        if (body.sourceUrl && !/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?(?:[/?#][^\s]*)?$/i.test(body.sourceUrl)) return json({}, 400);
        if (body.sourceUrl && (body.sourceUrl.length > 500 || !/^\d{4}-\d{2}-\d{2}$/.test(body.lastReviewed))) return json({}, 400);
        const values = { ...common, moduleId: body.moduleId, slug: body.slug, published: body.published,
          contentKk: body.content.kk, contentRu: body.content.ru, contentEn: body.content.en,
          sourceUrl: body.sourceUrl || null, lastReviewed: body.sourceUrl ? body.lastReviewed : null };
        const item = body.id ? await tx.lesson.update({ where: { id }, data: values }) : await tx.lesson.create({ data: { ...values, id } });
        reference = item.id;
        if (body.quiz !== undefined) {
          if (!body.quiz || typeof body.quiz !== "object" || Array.isArray(body.quiz)) throw new TypeError();
          const quiz = body.quiz as Record<string, unknown>;
          if (!translations(quiz.prompt, 500) || !translations(quiz.answer, 200) || !translations(quiz.distractor, 200) ||
              !translations(quiz.explanation, 1000) || !Object.keys(quiz).every(key => ["prompt","answer","distractor","explanation"].includes(key))) throw new TypeError();
          await tx.quiz.upsert({ where: { lessonId: item.id }, create: { lessonId: item.id }, update: {} });
          const questionId = item.id + "-q1";
          const previous = await tx.quizQuestion.findUnique({ where: { id: questionId } });
          let correct = 0;
          const choices: Record<string, string[]> = {};
          if (previous) {
            const original = previous.choices;
            if (!original || typeof original !== "object" || Array.isArray(original) || !Number.isInteger(previous.correct)) throw new TypeError();
            correct = previous.correct;
            for (const language of languageKeys) {
              const values = original[language];
              if (!Array.isArray(values) || values.length < 2 || correct < 0 || correct >= values.length || !values.every(value => typeof value === "string")) throw new TypeError();
              choices[language] = [...values] as string[];
              choices[language][correct] = quiz.answer[language];
              choices[language][correct === 0 ? 1 : 0] = quiz.distractor[language];
            }
          } else {
            for (const language of languageKeys) choices[language] = [quiz.answer[language], quiz.distractor[language]];
          }
          const question = { prompt: quiz.prompt, choices, correct, explanation: quiz.explanation };
          await tx.quizQuestion.upsert({ where: { id: questionId }, create: { ...question, quizId: item.id, id: questionId }, update: question });
        }
        break;
      }
    }
    await tx.adminEvent.create({ data: { actor: viewer.id, student: "", action: "academy." + body.kind + ".save", reference } });
    return json({ id: reference }, body.id ? 200 : 201);
  });
}

async function endpoint(request: Request) {
  try { return await handle(request); }
  catch (error) {
    if (error instanceof TypeError) return json({}, 400);
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    return json({}, code === "P2025" ? 404 : code === "P2002" || (code === "P2003" && request.method === "DELETE") ? 409 : code === "P2003" ? 400 : 503);
  }
}
export { endpoint as GET, endpoint as POST, endpoint as PUT, endpoint as PATCH, endpoint as DELETE };
