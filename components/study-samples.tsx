"use client";

import { useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { Locale } from "@/lib/i18n";

export type StudySample = {
  id: string;
  kind: "TASK" | "MESSAGE" | "EXPENSE" | "ANNOUNCEMENT" | "BUDGET";
  text: Record<Locale, string>;
  category: Record<Locale, string> | null;
  amount: string | null;
};

export function StudySamples({ samples, reset, busy }: {
  samples: StudySample[];
  reset?: () => Promise<boolean>;
  busy: boolean;
}) {
  const { locale, t } = useI18n();
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [restored, setRestored] = useState(false);
  const expenses = samples.filter(sample => sample.kind === "EXPENSE");
  const budget = BigInt(samples.find(sample => sample.kind === "BUDGET")?.amount ?? 0);
  const totals = new Map<string, bigint>();
  for (const row of expenses) {
    const category = row.category?.[locale] ?? "";
    totals.set(category, (totals.get(category) ?? 0n) + BigInt(row.amount ?? 0));
  }
  const spent = [...totals.values()].reduce((sum, value) => sum + value, 0n);
  const format = (amount: bigint) => new Intl.NumberFormat(locale, { style: "currency", currency: "KZT" }).format(Number(amount) / 100);
  const sections = [
    ["TASK", "sampleTasks"], ["MESSAGE", "sampleMessages"], ["ANNOUNCEMENT", "sampleAnnouncements"],
  ] as const;
  return <details className="panel space-y-4" open={!reset}>
    <summary className="cursor-pointer font-semibold">{t("sampleData")}</summary>
    {reset && <button className="button button-outline" type="button" disabled={busy} onClick={async () => {
      setRestored(false);
      setRestored(await reset());
    }}>{t("sampleReset")}</button>}
    {restored && <p role="status">{t("sampleResetDone")}</p>}
    {samples.length ? <div className="grid gap-4 md:grid-cols-2">
      {sections.map(([kind, title]) => <section key={kind} aria-label={t(title)}>
        <h2 className="font-semibold">{t(title)}</h2>
        <ol className="list-decimal space-y-1 pl-5">
          {samples.filter(sample => sample.kind === kind).map(sample => <li key={sample.id}>
            {sample.text[locale]}
            {kind === "TASK" && sample.amount !== null && <form className="form-stack mt-2" onSubmit={event => {
              event.preventDefault();
              setResult(/^\d{1,5}$/.test(answer) && BigInt(answer) * 100n === BigInt(sample.amount ?? 0));
            }}>
              <label>{t("sampleAnswer")}
                <input type="number" min={1} max={99999} step={1} required value={answer}
                  onChange={event => { setAnswer(event.target.value); setResult(null); }} />
              </label>
              <button className="button button-outline" type="submit">{t("sampleCheck")}</button>
              {result !== null && <p role="status">{t(result ? "correctAnswer" : "sampleTryAgain")}</p>}
            </form>}
          </li>)}
        </ol>
      </section>)}
      <section aria-label={t("sampleBudget")}>
        <h2 className="font-semibold">{t("sampleBudget")}</h2>
        <p>{t("sampleBudgetTotals", { budget: format(budget), spent: format(spent), balance: format(budget - spent) })}</p>
        <ul className="list-disc pl-5">{expenses.map(sample => <li key={sample.id}>
          {sample.text[locale]} · {sample.category?.[locale]} · {format(BigInt(sample.amount ?? 0))}
        </li>)}</ul>
        <dl className="mt-2">{[...totals].map(([category, total]) => <div key={category} className="flex justify-between gap-2">
          <dt>{category}</dt><dd>{format(total)}</dd>
        </div>)}</dl>
      </section>
    </div> : <p>{t("sampleEmpty")}</p>}
  </details>;
}
