"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Modal, PageHeading } from "@/components/ui";
import { CourseText } from "@/components/course-text";
import { useI18n } from "@/components/i18n-provider";
import { locales, localeNames, type Locale } from "@/lib/i18n";

type Text = Record<Locale, string>;
type Question = { id: string; position: number; prompt: Text; choices: Record<Locale, string[]>; correct: number; explanation: Text };
type QuestionDraft = { id?: string; lessonId:string; position:number; prompt:Text; explanation:Text; choices:Text[]; correct:number };
type Lesson = { id: string; title: Text; position: number; slug: string; published: boolean;
  contentKk: string; contentRu: string; contentEn: string; sourceUrl: string | null; lastReviewed: string | null;
  quiz: { published:boolean; questions: Question[] } | null };
type Module = { published:boolean; id: string; title: Text; position: number; lessons: Lesson[] };
type Track = { id: string; title: Text; position: number; slug: string; isBonus: boolean; published: boolean; modules: Module[] };
type Form = { kind: "track" | "module" | "lesson"; id?: string; title: Text; position: number; slug?: string;
  isBonus?: boolean; published?: boolean; trackId?: string; moduleId?: string; content?: Text; sourceUrl?: string;
  lastReviewed?: string; quiz?: { prompt: Text; answer: Text; distractor: Text; explanation: Text } };
const empty = (): Text => ({ kk: "", ru: "", en: "" });

export default function Academy() {
  const { t, locale } = useI18n();
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [draft, setDraft] = useState<Form | null>(null);
  const [question, setQuestion] = useState<QuestionDraft | null>(null);
  const [tab, setTab] = useState<Locale>(locale);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<"forbidden" | "conflict" | "other" | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/academy", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) { if (!controller.signal.aborted) setError(response.status === 403 ? "forbidden" : "other"); return; }
        const data = await response.json() as { tracks: Track[] };
        if (!controller.signal.aborted) setTracks(data.tracks);
      }).catch(() => { if (!controller.signal.aborted) setError("other"); });
    return () => controller.abort();
  }, [revision]);

  function open(next: Form) { setSaved(false); setTab(locale); setError(null); setDraft(next); }
  function editLesson(moduleId: string, lesson: Lesson) {

    open({
      kind: "lesson", id: lesson.id, moduleId, slug: lesson.slug, title: lesson.title, position: lesson.position,
      published: lesson.published, content: { kk: lesson.contentKk, ru: lesson.contentRu, en: lesson.contentEn },
      sourceUrl: lesson.sourceUrl ?? "", lastReviewed: lesson.lastReviewed ?? "",
    });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true); setError(null); setSaved(false);
    try {
      const response = await fetch("/api/admin/academy", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft),
      });
      if (!response.ok) { setError(response.status === 403 ? "forbidden" : "other"); return; }
      setDraft(null);
      setSaved(true);
      setRevision(value => value + 1);
    } catch { setError("other"); }
    finally { setBusy(false); }
  }

  async function remove(kind: "track" | "module" | "lesson" | "quiz", id: string, name: string) {
    if (!confirm(t("deleteNamed", { name }))) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/admin/academy", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id }),
      });
      if (!response.ok) { setError(response.status === 403 ? "forbidden" : response.status === 409 ? "conflict" : "other"); return; }
      setDraft(null); setSaved(true); setRevision(value => value + 1);
    } catch { setError("other"); }
    finally { setBusy(false); }
  }

  function openQuestion(lesson: Lesson, q?:Question) {
    setSaved(false); setError(null); setTab(locale);
    setQuestion(q ? {id:q.id,lessonId:lesson.id,position:q.position,prompt:q.prompt,explanation:q.explanation,correct:q.correct,
      choices:q.choices.kk.map((_,i)=>({kk:q.choices.kk[i],ru:q.choices.ru[i],en:q.choices.en[i]}))} :
      {lessonId:lesson.id,position:(lesson.quiz?.questions.at(-1)?.position ?? -1)+1,prompt:empty(),explanation:empty(),correct:0,choices:[empty(),empty()]});
  }
  async function submitQuestion(method:"PUT"|"DELETE"|"PATCH", body:object) {
    setBusy(true);setError(null);setSaved(false);
    try {
      const response=await fetch("/api/admin/academy",{method,headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"question",...body})});
      if(!response.ok){setError(response.status===409?"conflict":response.status===403?"forbidden":"other");return;}
      setQuestion(null);setSaved(true);setRevision(x=>x+1);
    }catch{setError("other");}finally{setBusy(false);}
  }
  const warning = error && <p role="alert" className="form-error">{t(error === "forbidden" ? "academyForbidden" : error === "conflict" ? "academyDeleteBlocked" : "academyError")}</p>;
  return <div className="space-y-5">
    <PageHeading title={t("academyAdmin")}>
      <Link className="button button-outline" href="/admin/accounts">{t("myProfile")}</Link>
      <button type="button" disabled={!tracks} className="button button-primary" onClick={() =>
        open({ kind: "track", title: empty(), position: 0, slug: "", published: false, isBonus: false })}>{t("academyAddTrack")}</button>
    </PageHeading>
    {!draft && !question && warning}
    {!draft && !question && saved && <p role="status">{t("academySaved")}</p>}
    {!tracks && !error && <p role="status">{t("loading")}</p>}
    {tracks && !tracks.length && <p>{t("courseEmpty")}</p>}
    {tracks?.map(track => <section key={track.id} className="panel space-y-4">
      <div className="flex flex-wrap justify-between gap-2"><h2>{track.title[locale]} · {t(track.published ? "academyPublished" : "academyDraft")}</h2>
        <div className="flex flex-wrap gap-2">
          <button className="button button-outline" type="button" onClick={() => {
            const { modules: omitted, ...model } = track;
            void omitted;
            open({ ...model, kind: "track" });
          }}>{t("academyEdit")}</button>
          <button disabled={busy} className="button button-outline" type="button" onClick={() => void remove("track", track.id, track.title[locale])}>{t("delete")}</button>
          <button className="button button-outline" type="button" onClick={() => open({ kind: "module", trackId: track.id, title: empty(), position: 0 })}>{t("academyAddModule")}</button>
        </div>
      </div>
      {track.modules.map(module => <section key={module.id} className="border-t pt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h3>{module.title[locale]} · {t(module.published?"academyPublished":"academyDraft")}</h3>
          <button className="text-link" type="button" disabled={busy} onClick={()=>void submitQuestion("PATCH",{kind:"module",id:module.id,published:!module.published})}>{t(module.published?"unpublishItem":"publishItem")}</button>
          <button className="text-link" type="button" onClick={() => open({ kind: "module", id: module.id, trackId: track.id, title: module.title, position: module.position })}>{t("academyEdit")}</button>
          <button disabled={busy} className="text-link" type="button" onClick={() => void remove("module", module.id, module.title[locale])}>{t("delete")}</button>
          <button className="text-link" type="button" onClick={() => open({ kind: "lesson", moduleId: module.id, title: empty(), position: 0, slug: "",
            published: false, content: empty(), sourceUrl: "", lastReviewed: "" })}>{t("academyAddLesson")}</button>
        </div>
        <ul>{module.lessons.map(lesson => <li className="py-1" key={lesson.id}>
          <button className="text-link" type="button" onClick={() => editLesson(module.id, lesson)}>{lesson.title[locale]}</button> · {t(lesson.published ? "academyPublished" : "academyDraft")}
          {" · "}<button disabled={busy} className="text-link" type="button" onClick={() => void remove("lesson", lesson.id, lesson.title[locale])}>{t("delete")}</button>
          {lesson.quiz && <>{" · "}<button disabled={busy} className="text-link" type="button" onClick={() => void remove("quiz", lesson.id, lesson.title[locale])}>{t("academyDeleteQuiz")}</button></>}
          {lesson.quiz && <button type="button" className="text-link" disabled={busy} onClick={()=>void submitQuestion("PATCH",{kind:"quiz",id:lesson.id,published:!lesson.quiz!.published})}>{t("academyQuestion")} · {t(lesson.quiz.published?"unpublishItem":"publishItem")}</button>}
          <ol>{lesson.quiz?.questions.map(q=><li key={q.id} className="flex flex-wrap gap-3">
            <button type="button" className="text-link" onClick={()=>openQuestion(lesson,q)}>{q.prompt[locale]}</button>
            <button disabled={busy} type="button" aria-label={t("deleteNamed",{name:q.prompt[locale]})} onClick={()=>{if(confirm(t("deleteNamed",{name:q.prompt[locale]})))void submitQuestion("DELETE",{id:q.id,lessonId:lesson.id});}}>{t("delete")}</button>
          </li>)}</ol>
          <button className="button button-outline" type="button" onClick={()=>openQuestion(lesson)}>{t("academyAddQuiz")}</button>
        </li>)}</ul>
      </section>)}
    </section>)}
    {question && <Modal open title={t("academyQuestion")} onClose={()=>{if(!busy){setQuestion(null);setError(null);}}}>
      <form className="form-stack" onSubmit={e=>{e.preventDefault();void submitQuestion("PUT",question);}}>
        <div>{locales.map(lang=><button key={lang} className="button button-outline" type="button" aria-pressed={tab===lang} onClick={()=>setTab(lang)}>{localeNames[lang]}</button>)}</div>
        {(["prompt","explanation"] as const).map(field=><label key={field}>{t(field==="prompt"?"academyQuestion":"academyExplanation")}<textarea required maxLength={field==="prompt"?500:1000} value={question[field][tab]} onChange={e=>setQuestion({...question,[field]:{...question[field],[tab]:e.target.value}})}/></label>)}
        <label>{t("academyPosition")}<input required type="number" min={0} max={10000} value={question.position} onChange={e=>setQuestion({...question,position:e.target.valueAsNumber})}/></label>
        {question.choices.map((choice,i)=><div key={i}><label>{t("quizOption")} {i+1}<input required maxLength={200} value={choice[tab]} onChange={e=>setQuestion({...question,choices:question.choices.map((v,j)=>j===i?{...v,[tab]:e.target.value}:v)})}/></label>
          <button type="button" disabled={question.choices.length<=2} aria-label={t("deleteNamed",{name:t("quizOption")+" "+(i+1)})} onClick={()=>setQuestion({...question,choices:question.choices.filter((_,j)=>j!==i),correct:question.correct===i?0:question.correct>i?question.correct-1:question.correct})}>{t("delete")}</button></div>)}
        <button type="button" className="button button-outline" disabled={question.choices.length>=8} onClick={()=>setQuestion({...question,choices:[...question.choices,empty()]})}>+ {t("quizOption")}</button>
        <label>{t("academyAnswer")}<select value={question.correct} onChange={e=>setQuestion({...question,correct:Number(e.target.value)})}>{question.choices.map((v,i)=><option value={i} key={i}>{i+1}. {v[tab]}</option>)}</select></label>
        {warning}<button disabled={busy} className="button button-primary">{t("save")}</button>
      </form></Modal>}
    {draft && <Modal open wide title={t("academyEdit")} onClose={() => { if (!busy) { setDraft(null); setError(null); } }}>
      <form onSubmit={save} className="form-stack">
        <div className="learning-tools">{locales.map(lang => <button type="button" className={"button button-" + (lang === tab ? "primary" : "outline")} aria-pressed={lang === tab} key={lang} onClick={() => setTab(lang)}>{localeNames[lang]}</button>)}</div>
        <label>{t("academyTitle")}<input required value={draft.title[tab]} maxLength={120} onChange={event => setDraft({ ...draft, title: { ...draft.title, [tab]: event.target.value } })} /></label>
        <label>{t("academyPosition")}<input type="number" min={0} max={10000} required value={draft.position} onChange={event => setDraft({ ...draft, position: event.target.valueAsNumber })} /></label>
        {draft.kind !== "module" && <>
          <label>{t("academySlug")}<input required pattern="[a-z0-9\-]{1,80}" value={draft.slug ?? ""} onChange={event => setDraft({ ...draft, slug: event.target.value })} /></label>
          <label>{t("academyPublished")}<select value={String(draft.published)} onChange={event => setDraft({ ...draft, published: event.target.value === "true" })}>
            <option value="true">{t("academyPublished")}</option><option value="false">{t("academyDraft")}</option>
          </select></label>
        </>}
        {draft.kind === "track" && <label>{t("courseBonus")}<select value={String(draft.isBonus)} onChange={event => setDraft({ ...draft, isBonus: event.target.value === "true" })}>
          <option value="false">{t("academyNo")}</option><option value="true">{t("academyYes")}</option>
        </select></label>}
        {draft.content && <>
          <label>{t("academyMarkdown")}<textarea rows={7} required value={draft.content[tab]} maxLength={12000}
            onChange={event => setDraft({ ...draft, content: { ...draft.content!, [tab]: event.target.value } })} /></label>
          <section className="panel"><h3>{t("academyPreview")}</h3><CourseText content={draft.content[tab]} /></section>
          <label>{t("source")}<input type="url" maxLength={500} value={draft.sourceUrl ?? ""} onChange={event => setDraft({ ...draft, sourceUrl: event.target.value })} /></label>
          <label>{t("academyReviewDate")}<input type="date" value={draft.lastReviewed ?? ""} onChange={event => setDraft({ ...draft, lastReviewed: event.target.value })} /></label>

        </>}
        {warning}
        <div className="modal-actions"><button className="button button-primary" type="submit" disabled={busy}>{t("save")}</button></div>
      </form>
    </Modal>}
  </div>;
}
