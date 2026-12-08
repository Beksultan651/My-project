"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/components/i18n-provider";
import { Modal, PageHeading } from "@/components/ui";
import { CourseText } from "@/components/course-text";

type Text = Record<"kk" | "ru" | "en", string>;
type Lesson = { slug: string; title: Text; progress: { score: number }[] };
type Track = { slug: string; title: Text; isBonus: boolean; modules: { id: string; title: Text; lessons: Lesson[] }[] };
type Catalog = { tracks: Track[]; assignments: { id: string; body: string; dueAt: string | null }[]; canManage: boolean };
type Detail = {
  slug: string; title: Text; contentKk: string; contentRu: string; contentEn: string;
  sourceUrl: string | null; lastReviewed: string | null;
  quiz: { questions: { id: string; prompt: Text; choices: Record<keyof Text, string[]> }[] } | null;
};
type Score = { score: number; feedback: { id: string; correct: boolean; explanation: Text }[] };
const labels = {
  continue: {kk:"Оқуды жалғастыру",ru:"Продолжить обучение",en:"Continue learning"},
  assignments: {kk:"Ашық тапсырмалар",ru:"Открытые задания",en:"Open assignments"},
  empty: {kk:"Оқу каталогы әзірге бос.",ru:"Каталог пока пуст.",en:"The course catalog is empty."},
  bonus: {kk:"Қосымша",ru:"Дополнительно",en:"Bonus"},
  done: {kk:"Бағыт аяқталды",ru:"Трек завершён",en:"Track completed"},
  score: {kk:"Нәтиже",ru:"Результат",en:"Score"},
};
function safeSource(input: string | null) {
  try { const url = new URL(input ?? ""); return url.protocol === "https:" ? url.href : null; }
  catch { return null; }
}
export default function LearnPage() {
  const { t, locale, date } = useI18n();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [slug, setSlug] = useState("");
  const [answers, setAnswers] = useState<number[]>([]);
  const [score, setScore] = useState<Score | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [request, setRequest] = useState(0);
  const refresh = useCallback(() => setRequest(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/course", { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!controller.signal.aborted) setCatalog(result);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [request]);
  useEffect(() => {
    const key = window.location.hash.slice(1);
    if (!/^[a-z0-9-]{1,80}$/.test(key)) return;
    const openFromLink = setTimeout(() => setSlug(key), 0);
    return () => clearTimeout(openFromLink);
  }, []);
  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    fetch("/api/course?lesson=" + encodeURIComponent(slug), { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error();
        const { lesson } = await response.json();
        if (!controller.signal.aborted) setDetail(lesson);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [slug, request]);

  const tracks = catalog?.tracks ?? [];
  const lessons = tracks.flatMap(track => track.modules.flatMap(module => module.lessons));
  const done = lessons.filter(lesson => lesson.progress.length > 0).length;
  const next = lessons.find(lesson => !lesson.progress.length);
  const questions = detail?.quiz?.questions ?? [];
  async function finish() {
    if (!detail) return;
    setBusy(true); setFailed(false);
    try {
      const response = await fetch("/api/course", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: detail.slug, answers }),
      });
      if (!response.ok) throw new Error();
      setScore(await response.json());
      refresh();
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  function open(lesson: Lesson) {
    setDetail(null); setAnswers([]); setScore(null); setFailed(false); setSlug(lesson.slug);
  }
  function close() {
    setSlug(""); setDetail(null); setAnswers([]); setScore(null);
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
  }
  const source = safeSource(detail?.sourceUrl ?? null);
  const body = detail ? ({ kk: detail.contentKk, ru: detail.contentRu, en: detail.contentEn })[locale] : "";
  const errors = failed && <p role="alert" className="form-error">{t(slug ? "serverUnavailable" : "courseCatalogUnavailable")}{" "}
    <button type="button" className="text-link" onClick={() => { setFailed(false); refresh(); }}>{t("retryPage")}</button>
  </p>;
  return <div className="space-y-6">
    <PageHeading title={t("learn")} description={t("learnSubtitle")}>
      {catalog?.canManage && <>
        <Link href="/admin/academy" className="button button-primary">{t("academyAdmin")}</Link>
        <Link href="/admin/accounts?view=users" className="button button-outline">{t("academyResults")}</Link>
      </>}
      <Link href="/dashboard" className="button button-outline">{t("dashboard")}</Link>
      {next && <button type="button" className="button button-primary" onClick={() => open(next)}>{labels.continue[locale]}</button>}
      {done > 0 && <Link href="/learn/complete" className="button button-outline">{t("courseCompletion")}</Link>}
    </PageHeading>
    <p className="text-muted">{t("lessonEducationNote")}</p>
    {!slug && errors}
    {!catalog && !failed && <p role="status">{t("loading")}</p>}
    {catalog && <section className="panel space-y-3">
      <h2>{t("lessonsCompleted")} · {done} / {lessons.length}</h2>
      <progress className="w-full accent-green-600" aria-label={t("lessonsCompleted")} value={done} max={Math.max(1, lessons.length)} />
      {catalog.assignments.length > 0 && <>
        <h3>{labels.assignments[locale]}</h3>
        <ul className="space-y-2">{catalog.assignments.map(task => <li key={task.id}>
          {task.body}{task.dueAt && " · " + date(task.dueAt.slice(0, 10), true)}
        </li>)}</ul>
        <Link href="/supervision" className="text-link">{t("learningOffice")}</Link>
      </>}
    </section>}
    {catalog && tracks.length === 0 && <p className="panel">{labels.empty[locale]}</p>}
    <div className="grid gap-4 md:grid-cols-2">
      {tracks.map(track => {
        const units = track.modules.flatMap(module => module.lessons);
        const complete = units.filter(lesson => lesson.progress.length > 0).length;
        return <section key={track.slug} className="panel space-y-3">
          <h2>{track.title[locale]} {track.isBonus && <small className="text-muted">· {labels.bonus[locale]}</small>}</h2>
          <p>{complete} / {units.length}</p>
          <progress className="w-full accent-green-600" aria-label={track.title[locale]} value={complete} max={Math.max(1, units.length)} />
          {units.length > 0 && units.length === complete && <p role="status">{labels.done[locale]}</p>}
          {track.modules.map(module => <div key={module.id}>
            {module.title[locale] !== track.title[locale] && <h3>{module.title[locale]}</h3>}
            <ul className="divide-y divide-current/10">
              {module.lessons.map(lesson => <li key={lesson.slug} className="flex justify-between gap-3 py-2">
                <button type="button" className="text-link text-left" onClick={() => open(lesson)}>{lesson.title[locale]}</button>
                {lesson.progress.length > 0 && <span className="text-muted">{t("complete")}</span>}
              </li>)}
            </ul>
          </div>)}
        </section>;
      })}
    </div>
    {!!slug && <Modal open wide title={detail?.title[locale] ?? t("lesson")} onClose={() => { if (!busy) close(); }}>
      {!detail && !failed && <p role="status">{t("loading")}</p>}
      {errors}
      {detail && <div className="space-y-4">
        <div className="lesson-reader"><CourseText content={body}/></div>
        {source && <p><a className="text-link" href={source} target="_blank" rel="noreferrer">{t("source")}</a>
          {" · " + (detail.lastReviewed ? t("lessonReviewed", { date: date(detail.lastReviewed, true) }) : t("courseNeedsReview"))}</p>}
        {questions.map((question, index) => <fieldset className="lesson-quiz space-y-2" key={question.id}>
          <legend>{question.prompt[locale]}</legend>
          {question.choices[locale].map((choice, option) => <label className="quiz-option" key={option}>
            <input type="radio" name={question.id} checked={answers[index] === option}
              onChange={() => { setAnswers(current => { const next = [...current]; next[index] = option; return next; }); setScore(null); }} />
            {choice}
          </label>)}
          {score?.feedback[index] && <p role="status">{t(score.feedback[index].correct ? "correctAnswer" : "wrongAnswer")} · {score.feedback[index].explanation[locale]}</p>}
        </fieldset>)}
        {questions.length > 0 && <button type="button" className="button button-primary"
          disabled={busy || !questions.every((_, index) => typeof answers[index] === "number")}
          onClick={() => void finish()}>{t("finishLesson")}</button>}
        {score && <p role="status">{labels.score[locale]} · {score.score}%</p>}
        {(detail.slug === "emergency-fund" || detail.slug === "lesson-3") && <Link className="button button-outline" href="/goals">{t("courseGoalAction")}</Link>}
        {["bonds", "stocks", "kase", "markets"].includes(detail.slug) && <Link className="button button-outline" href="/market">{t("courseMarketAction")}</Link>}
      </div>}
    </Modal>}
  </div>;
}
