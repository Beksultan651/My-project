"use client";

import { useEffect, useState } from "react";
import { lessons } from "@/lib/finance";
import { localizeLessons } from "@/lib/lesson-translations";
import { useFinance } from "./finance-provider";
import { useI18n } from "./i18n-provider";
import { Modal } from "./ui";

export function BuiltinLessons() {
  const { data, update } = useFinance();
  const { locale, t } = useI18n();
  const [slug, setSlug] = useState("");
  const [answer, setAnswer] = useState<number | null>(null);
  const [result, setResult] = useState<"wrong" | "saved" | "error" | null>(null);
  const [busy, setBusy] = useState(false);
  const items = localizeLessons(lessons, locale);
  const selected = items.find((lesson) => lesson.id === slug);
  const completed = items.filter((lesson) => data.completedLessons.includes(lesson.id)).length;

  useEffect(() => {
    const key = window.location.hash.slice(1);
    if (lessons.some((lesson) => lesson.id === key)) {
      const timer = window.setTimeout(() => setSlug(key), 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  function open(id: string) { setSlug(id); setAnswer(null); setResult(null); }
  function close() {
    setSlug(""); setAnswer(null); setResult(null);
    if (window.location.hash) history.replaceState(null, "", window.location.pathname);
  }
  async function finish() {
    if (!selected || answer === null || busy) return;
    if (answer !== selected.correct) { setResult("wrong"); return; }
    if (data.completedLessons.includes(selected.id)) { setResult("saved"); return; }
    setBusy(true);
    try {
      const saved = await update((current) => ({ ...current, completedLessons: current.completedLessons.includes(selected.id)
        ? current.completedLessons : [...current.completedLessons, selected.id] }));
      setResult(saved ? "saved" : "error");
    } finally { setBusy(false); }
  }

  return <section className="panel space-y-3" aria-labelledby="builtin-lessons-heading">
    <h2 id="builtin-lessons-heading">{t("builtinLessonsTitle")}</h2>
    <p className="text-muted">{t("builtinLessonsNote")}</p>
    <p>{t("lessonsCompleted")} · {completed} / {items.length}</p>
    <progress className="w-full accent-green-600" aria-label={t("lessonsCompleted")} value={completed} max={items.length}/>
    <ul className="divide-y divide-current/10">
      {items.map((lesson) => <li key={lesson.id} className="flex justify-between gap-3 py-2">
        <button type="button" className="text-link text-left" onClick={() => open(lesson.id)}>{lesson.title}</button>
        {data.completedLessons.includes(lesson.id) && <span className="text-muted">{t("complete")}</span>}
      </li>)}
    </ul>
    {selected && <Modal open wide title={selected.title} onClose={() => { if (!busy) close(); }}>
      <div className="space-y-4">
        <div className="lesson-reader">{selected.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
        <fieldset className="lesson-quiz space-y-2">
          <legend>{selected.question}</legend>
          {selected.answers.map((choice, index) => <label className="quiz-option" key={index}>
            <input type="radio" name="builtin-answer" checked={answer === index} onChange={() => { setAnswer(index); setResult(null); }}/>{choice}
          </label>)}
        </fieldset>
        <button type="button" className="button button-primary" disabled={answer === null || busy} onClick={() => void finish()}>{t("finishLesson")}</button>
        {result && <p role="status">{t(result === "wrong" ? "wrongAnswer" : result === "saved" ? "lessonFinished" : "builtinSaveError")}</p>}
      </div>
    </Modal>}
  </section>;
}
