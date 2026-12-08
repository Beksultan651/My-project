"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeading } from "@/components/ui";
import { useI18n } from "@/components/i18n-provider";
import type { Locale } from "@/lib/i18n";

type Track = { slug: string; title: Record<Locale, string>; modules: { lessons: { progress: unknown[] }[] }[] };

export default function LearningSummary() {
  const { t, locale } = useI18n();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/course", { signal: request.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error();
      const catalog = await response.json();
      if (!request.signal.aborted) {
        setTracks(catalog.tracks);
        setStatus("ready");
      }
    }).catch(() => { if (!request.signal.aborted) setStatus("error"); });
    return () => request.abort();
  }, [attempt]);
  const progress = tracks.map(track => {
    const lessons = track.modules.flatMap(module => module.lessons);
    return { slug: track.slug, title: track.title[locale], total: lessons.length,
      done: lessons.filter(lesson => lesson.progress.length).length };
  });
  const complete = progress.some(track => track.total > 0) && progress.every(track => track.done === track.total);
  return <div className="space-y-5">
    <PageHeading title={t("courseCompletion")}><Link className="button button-outline" href="/learn">{t("learn")}</Link></PageHeading>
    {status === "loading" && <p role="status">{t("loading")}</p>}
    {status === "error" && <p role="alert">{t("courseCatalogUnavailable")}{" "}<button type="button" className="text-link" onClick={() => {
      setStatus("loading"); setAttempt(value => value + 1);
    }}>{t("retryPage")}</button></p>}
    {status === "ready" && <section className="panel space-y-3">
      {complete && <p role="status">{t("courseComplete")}</p>}
      <ul className="space-y-3">{progress.map(track => <li key={track.slug}>
        <h2>{track.title}</h2>
        <p>{track.done} / {track.total}</p>
        <progress className="w-full accent-green-600" aria-label={track.title} value={track.done} max={Math.max(1, track.total)} />
      </li>)}</ul>
      <Link className="text-link" href="/learn">{t("learnNow")}</Link>
    </section>}
  </div>;
}
