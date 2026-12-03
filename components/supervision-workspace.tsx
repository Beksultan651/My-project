"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageHeading } from "@/components/ui";
import { LearningWorkspace } from "@/components/learning-workspace";
import { useI18n } from "@/components/i18n-provider";
import { createRecordId } from "@/lib/record-id";
import { csvDocument } from "@/lib/csv";
import { localToday as today } from "@/lib/finance";

type Operation = {
  date: string;
  amount: number;
  type: string;
  description: string;
  category: string;
  currency: string;
};
type Row = {
  id: string;
  name: string;
  active: boolean;
  permissions: string[];
  grants: { date: string; amount: number; note: string }[];
  operations: Operation[];
  goals: { name: string; saved: number; target: number }[];
  budget: number | null;
};
type Payload = {
  registered: number;
  isAdmin: boolean;
  admins: { id: string; username: string }[];
  rows: Row[];
  consentEvents: { id: string; action: "allow" | "revoke"; reference: string; createdAt: string }[];
  messages: {
    id: string;
    studentId: string;
    adminId: string;
    fromAdmin: boolean;
    body: string;
    readAt: string | null;
    createdAt: string;
    advice: boolean;
  }[];
};
const money = (n: number) =>
  new Intl.NumberFormat("kk-KZ", { maximumFractionDigits: 2 }).format(n / 100) +
  " ₸";
const sum = (rows: { amount: number }[]) =>
  rows.reduce((s, x) => s + x.amount, 0);
const expenses = (r: Row) =>
  r.operations.filter((x) => x.type === "expense" && x.currency === "KZT");
const panels = [
  "Шолу",
  "Пайдаланушылар",
  "Тапсырмалар",
  "Қаржы профилі",
  "Қаражат",
  "Аналитика",
  "Хабарламалар",
  "Есептер",
] as const;
function downloadReport(file: Blob) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = "qarjy-report.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function SupervisionPage() {
  const { t, locale } = useI18n();
  const [data, setData] = useState<Payload | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [directoryScope, setDirectoryScope] = useState<"all" | "consent">("all");
  const [demoAnswer, setDemoAnswer] = useState("");
  const [demoResult, setDemoResult] = useState<"correct" | "retry" | null>(null);
  const [panel, setPanel] = useState<string>("Шолу"),
    [search, setSearch] = useState(""),
    [active, setActive] = useState(false),
    [selected, setSelected] = useState("");
  const [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [category, setCategory] = useState(""),
    [period, setPeriod] = useState("month");
  const [note, setNote] = useState(""),
    [amount, setAmount] = useState(""),
    [date, setDate] = useState(today),
    [message, setMessage] = useState(""),
    [advice, setAdvice] = useState(false);
  const retry = useRef({ signature: "", key: "" }),
    inFlight = useRef(false);
  const requestSequence = useRef(0);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const sequence = ++requestSequence.current;
    const current = () => !signal?.aborted && requestSequence.current === sequence;
    try {
      const r = await fetch("/api/supervision", { cache: "no-store", signal });
      if (!r.ok) {
        if (current() && (r.status === 401 || r.status === 403)) setData(null);
        throw new Error();
      }
      const result = await r.json();
      if (current()) {
        setData(result);
        setError("");
      }
      return true;
    } catch {
      if (current()) setError("Деректерді жүктеу мүмкін болмады. Қайталап көріңіз.");
      return false;
    }
  }, []);
  useEffect(() => {
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 30000;

    function schedule(wait: number) {
      timer = setTimeout(async () => {
        if (document.hidden) return;
        const request = new AbortController();
        controller = request;
        const ok = await refresh(request.signal);
        if (request.signal.aborted) return;
        delay = ok ? 30000 : Math.min(delay * 2, 240000);
        schedule(delay);
      }, wait);
    }
    function onVisibility() {
      clearTimeout(timer);
      controller?.abort();
      if (!document.hidden) schedule(0);
    }

    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearTimeout(timer);
      controller?.abort();
    };
  }, [refresh]);
  async function send(body: Record<string, unknown>) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    try {
      const r = await fetch("/api/supervision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error();
      await refresh();
      return true;
    } catch {
      setError(
        "Әрекет сақталмады. Рұқсат пен енгізілген деректерді тексеріңіз.",
      );
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  if (!data)
    return (
      <section className="panel" role="status">
        {error || "Жүктелуде…"}{" "}
        {error && <button onClick={() => void refresh()}>Қайталау</button>}
      </section>
    );
  const learningView = panel === "Пайдаланушылар" || panel === "Тапсырмалар";
  const admin = data.isAdmin,
    visible = data.rows.filter(
      (r) =>
        r.name.toLowerCase().includes(search.toLowerCase()) &&
        (!active || r.active),
    );
  const peers = admin
    ? visible.map((r) => ({ id: r.id, username: r.name }))
    : data.admins;
  const peer = peers.find((p) => p.id === selected)?.id ?? peers[0]?.id ?? "";
  const person = admin ? visible.find((r) => r.id === peer) : data.rows[0];
  const rows = admin ? visible : data.rows,
    granted = rows.reduce((n, r) => n + sum(r.grants), 0),
    spent = rows.reduce((n, r) => n + sum(expenses(r)), 0);
  const ops = rows.flatMap((r) =>
    expenses(r).map((x) => ({ ...x, user: r.name })),
  );
  const filtered = ops.filter(
    (x) =>
      (!from || x.date >= from) &&
      (!to || x.date <= to) &&
      (!category || category === x.category),
  );
  const groups = new Map<string, number>(),
    times = new Map<string, number>();
  for (const op of filtered) {
    groups.set(op.category, (groups.get(op.category) ?? 0) + op.amount);
    let key = op.date;
    if (period === "month") key = key.slice(0, 7);
    if (period === "week") {
      const d = new Date(key + "T12:00:00Z");
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      key = d.toISOString().slice(0, 10);
    }
    times.set(key, (times.get(key) ?? 0) + op.amount);
  }
  const chat = data.messages.filter(
      (m) => (admin ? m.studentId : m.adminId) === peer,
    ),
    unread = data.messages.filter(
      (m) => !m.readAt && m.fromAdmin !== admin,
    ).length;
  const linked = admin ? !!person : !!person?.permissions.includes(peer);
  const recentConsent = data.consentEvents.find((event) => event.reference === peer && event.action === "allow");
  const consentDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Almaty" });
  async function report(target: Row[]) {
    if (!target.length || inFlight.current) return;
    if (admin) {
      inFlight.current = true;
      setBusy(true);
      try {
        const response = await fetch("/api/supervision", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "export", peer: "", scope: target.map((r) => r.id) }),
        });
        if (!response.ok) throw new Error();
        downloadReport(await response.blob());
      } catch {
        await refresh();
        setError("Есеп жүктелмеді. Рұқсат пен таңдалған пайдаланушыларды тексеріңіз.");
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
      return;
    }
    const rows = [
      ["Пайдаланушы", "Бөлінді (₸)", "Шығын (₸)", "Қалдық (₸)"],
      ...target.map((r) => {
        const g = sum(r.grants),
          s = sum(expenses(r));
        return [
          r.name,
          BigInt(g),
          BigInt(s),
          BigInt(g - s),
        ];
      }),
    ];
    downloadReport(new Blob([csvDocument(rows)], { type: "text/csv;charset=utf-8" }));
  }
  function bars(values: Map<string, number>) {
    const max = Math.max(1, ...values.values());
    return values.size ? (
      <dl className="space-y-3">
        {[...values]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>
                {money(value)}{" "}
                <progress
                  className="w-full accent-green-600"
                  max={max}
                  value={value}
                />
              </dd>
            </div>
          ))}
      </dl>
    ) : (
      <p>Таңдалған кезеңде шығын жоқ.</p>
    );
  }
  return (
    <div className="space-y-5">
      <PageHeading
        title={admin ? "Әкімші панелі" : "Менің оқу кабинетім"}
        description="Виртуалды қаражат және пайдаланушы енгізген оқу операциялары. Сомалар теңгемен есептеледі."
      />
      {!admin && (
        <details className="panel space-y-4" open>
          <summary className="cursor-pointer font-semibold">Оқу кабинетінің мысалдары</summary>
          <p>Төмендегі оқу мысалдарын әкімшіге қосылмай қарай аласыз.</p>
          <div className="grid gap-4 md:grid-cols-3">
            <section>
              <h2 className="font-semibold">Тапсырмалар</h2>
              <ol className="list-decimal space-y-1 pl-5">
                <li>Бір апталық шығындарды санаттарға бөліңіз.</li>
                <li>
                  Кітапқа 12 000 ₸ жинау үшін төрт аптаға жоспар құрыңыз.
                  <form className="form-stack mt-2" onSubmit={event=>{
                    event.preventDefault();
                    setDemoResult(Number(demoAnswer)===3000?"correct":"retry");
                  }}>
                    <label>Аптасына қанша теңге жинау керек?
                      <input type="number" min={1} max={12000} step={1} required value={demoAnswer}
                        onChange={event=>{setDemoAnswer(event.target.value);setDemoResult(null);}} />
                    </label>
                    <button className="button button-outline" type="submit">Жауапты тексеру</button>
                    {demoResult&&<p role="status">{demoResult==="correct"
                      ?"Дұрыс! 3 000 ₸ × 4 апта = 12 000 ₸."
                      :"Тағы бір рет есептеңіз. Жалпы соманы төрт аптаға бөліңіз."}</p>}
                  </form>
                </li>
                <li>Жоспарланған және жұмсалған соманы салыстырыңыз.</li>
                <li>Тұрақты және өзгермелі шығындарды ажыратыңыз.</li>
                <li>Апталық жолақыны бір айға есептеңіз.</li>
                <li>Күтпеген шығынға арналған қордың мақсатын белгілеңіз.</li>
                <li>Екі дүкендегі тауардың бірлік бағасын салыстырыңыз.</li>
                <li>Айлық жазылымдардың бір жылдық құнын есептеңіз.</li>
                <li>Қажетті шығын мен қалауыңыз бойынша шығынды бөліңіз.</li>
                <li>Бір аптаға жоспар құрып, соңында нақты нәтижені белгілеңіз.</li>
              </ol>
            </section>
            <section>
              <h2 className="font-semibold">Хабарлама үлгісі</h2>
              <p><strong>Тәлімгер:</strong> Көлік шығыны жоспардан асса, келесі аптаға жаңа шек есептеңіз.</p>
              <p><strong>Оқушы:</strong> Келесі аптада көлік пен тамақ шығындарын бөлек жазамын.</p>
              <ol start={3} className="list-decimal space-y-1 pl-5">
                <li>Тәлімгер: Кітапқа жинау жоспарын аптаға бөліп көріңіз.</li>
                <li>Оқушы: Төрт аптаға 3 000 ₸-ден жоспарладым.</li>
                <li>Тәлімгер: Қай санатта жоспардан артық жұмсадыңыз?</li>
                <li>Оқушы: Тамақ санатында 500 ₸ артық шықты.</li>
                <li>Тәлімгер: Келесі бюджетке күтпеген шығын жолын қосыңыз.</li>
                <li>Оқушы: Қорға 1 500 ₸ бөлдім.</li>
                <li>Тәлімгер: Жазылымның айлық және жылдық бағасын салыстырыңыз.</li>
                <li>Оқушы: Жылдық соманы есептеп, бюджетке енгіздім.</li>
              </ol>
            </section>
            <section>
              <h2 className="font-semibold">Оқу бюджеті және талдау</h2>
              <p>Апталық шартты бюджет — 20 000 ₸.</p>
              <ul className="list-disc pl-5">
                <li>Автобус — 1 200 ₸</li>
                <li>Метро — 800 ₸</li>
                <li>Жол картасын толықтыру — 2 000 ₸</li>
                <li>Азық-түлік — 2 500 ₸</li>
                <li>Түскі ас — 2 000 ₸</li>
                <li>Жеміс — 1 200 ₸</li>
                <li>Сусын — 800 ₸</li>
                <li>Дәптер — 900 ₸</li>
                <li>Кітап — 2 000 ₸</li>
                <li>Қалам — 600 ₸</li>
              </ul>
              <p>Жұмсалғаны — 14 000 ₸ (70%). Қалғаны — 6 000 ₸.</p>
            </section>
          </div>
        </details>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {unread > 0 && (
        <button
          className="button button-outline"
          onClick={() => {
            const m = data.messages.find(
              (m) => !m.readAt && m.fromAdmin !== admin,
            );
            if (m) {
              setSearch("");
              setActive(false);
              setSelected(admin ? m.studentId : m.adminId);
            }
            setPanel("Хабарламалар");
          }}
        >
          Жаңа хабарламалар: {unread}
        </button>
      )}
      <div className="grid gap-5 md:grid-cols-[12rem_minmax(0,1fr)]">
        <nav
          className="panel flex flex-wrap gap-2 md:flex-col md:self-start"
          aria-label="Кабинет бөлімдері"
        >
          {panels
            .filter((p) => admin || (p !== "Пайдаланушылар" && p !== "Қаржы профилі"))
            .map((p) => (
              <button
                key={p}
                className={
                  panel === p
                    ? "button button-primary"
                    : "button button-outline"
                }
                onClick={() => {
                  if (p === "Пайдаланушылар") setDirectoryScope("all");
                  setPanel(p);
                }}
              >
                {p}
              </button>
            ))}
        </nav>
        {learningView ? (
          <section className="min-w-0 space-y-4">
            <h2>{panel === "Тапсырмалар" ? "Тапсырмалар менеджері" : panel}</h2>
            <LearningWorkspace key={panel + directoryScope} admin={admin} view={panel === "Пайдаланушылар" ? "people" : "tasks"}
              consentIds={new Set(data.rows.map((row) => row.id))} initialScope={directoryScope} />
          </section>
        ) : <section className="panel space-y-4">
          <h2>{panel}</h2>
          {admin && panel !== "Шолу" && (
            <div className="form-stack">
              <label>
                Аты бойынша іздеу
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />{" "}
                Белсенді сессиясы барлар
              </label>
            </div>
          )}
          {(!admin ||
            ["Қаржы профилі", "Қаражат", "Хабарламалар", "Есептер"].includes(
              panel,
            )) && (
            <label className="form-stack">
              {admin ? "Пайдаланушы" : "Әкімші"}
              <select
                value={peer}
                onChange={(e) => setSelected(e.target.value)}
              >
                {!peers.length && <option value="">Тізім бос</option>}
                {peers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.username}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!admin && peer && panel === "Шолу" && (
            <div className="space-y-2">
              <p>{t("consentScope")}</p>
              {linked && recentConsent && <p>{t("consentSince", { date: consentDate.format(new Date(recentConsent.createdAt)) })}</p>}
              <button
                className="button button-outline"
                disabled={busy}
                onClick={() =>
                  void send({ action: "permission", peer, active: !linked })
                }
              >
                {t(linked ? "consentRevoke" : "consentGrant")}
              </button>
            </div>
          )}
          {!admin && panel === "Шолу" && <details>
            <summary>{t("consentHistory")}</summary>
            {!data.consentEvents.length ? <p>{t("consentNoHistory")}</p> : <ul className="space-y-2">
              {data.consentEvents.map((event) => <li key={event.id}>
                {t(event.action === "allow" ? "consentGranted" : "consentRevoked")} · {consentDate.format(new Date(event.createdAt))}
                {data.admins.find((candidate) => candidate.id === event.reference)?.username &&
                  " · " + data.admins.find((candidate) => candidate.id === event.reference)?.username}
              </li>)}
            </ul>}
          </details>}
          {admin && !rows.length && (
            <p>Сүзгіге сәйкес рұқсат берген пайдаланушылар жоқ.</p>
          )}
          {panel === "Шолу" && (
            <>
              {admin && <div className="grid gap-3 sm:grid-cols-2">
                <button type="button" className="panel text-left hover:border-current" onClick={() => { setDirectoryScope("all"); setPanel("Пайдаланушылар"); }}>
                  <small>Тіркелген пайдаланушылар</small>
                  <h3>{data.registered}</h3>
                  <span className="text-link">Толық тізімді ашу</span>
                </button>
                <button type="button" className="panel text-left hover:border-current" onClick={() => { setDirectoryScope("consent"); setPanel("Пайдаланушылар"); }}>
                  <small>Бақылаудағы пайдаланушылар</small>
                  <h3>{data.rows.length}</h3>
                  <span className="text-link">Рұқсат бергендерді ашу</span>
                </button>
              </div>}
              <div className="grid gap-3 sm:grid-cols-2">
                {(admin
                  ? [
                      [
                        "Белсенді сессиясы барлар",
                        rows.filter((x) => x.active).length,
                      ],
                    ]
                  : []
                )
                  .concat([
                    ["Бөлінген виртуалды қаражат", money(granted)],
                    ["Енгізілген шығын", money(spent)],
                    ["Бөлінген қаражаттан қалғаны", money(granted - spent)],
                  ])
                  .map(([label, value]) => (
                    <div className="panel" key={label}>
                      <small>{label}</small>
                      <h3>{value}</h3>
                    </div>
                  ))}
              </div>
              {rows.map((r) => {
                const g = sum(r.grants),
                  s = sum(expenses(r)),
                  monthly = sum(
                    expenses(r).filter((x) =>
                      x.date.startsWith(today().slice(0, 7)),
                    ),
                  );
                return (
                  <div key={r.id}>
                    {r.budget !== null && monthly > r.budget && (
                      <p>
                        {r.name} · Айлық шығын жоспардан{" "}
                        {money(monthly - r.budget)} асты.
                      </p>
                    )}
                    {g > 0 && g - s <= g * 0.1 && (
                      <p>
                        {r.name} · Виртуалды қалдық бастапқы қаражаттың 10%-ына
                        немесе одан төмен түсті.
                      </p>
                    )}
                  </div>
                );
              })}
              <h3>Санаттар бойынша шығын</h3>
              {bars(groups)}
            </>
          )}
          {panel === "Қаржы профилі" && person && (
            <>
              <h3>{person.name}</h3>
              <p>
                Бөлінді: {money(sum(person.grants))} · Шығын:{" "}
                {money(sum(expenses(person)))} · Қалдық:{" "}
                {money(sum(person.grants) - sum(expenses(person)))}
              </p>
              <h3>Жинақ мақсаттары</h3>
              {person.goals.length ? (
                person.goals.map((g, i) => (
                  <p key={i}>
                    {g.name} · {Math.round((g.saved / g.target) * 100)}%
                  </p>
                ))
              ) : (
                <p>Мақсат жоқ.</p>
              )}
              <h3>Операциялар тарихы</h3>
              {person.operations.length ? (
                person.operations.map((x, i) => (
                  <p key={i}>
                    {x.date} · {x.description} ·{" "}
                    {x.type === "expense" ? "−" : "+"}
                    {(x.amount / 100).toLocaleString("kk-KZ")} {x.currency}
                  </p>
                ))
              ) : (
                <p>Операция жоқ.</p>
              )}
            </>
          )}
          {panel === "Қаражат" && person && (
            <>
              {admin && (
                <form
                  className="form-stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const signature = JSON.stringify([
                      peer,
                      amount,
                      date,
                      note,
                    ]);
                    if (retry.current.signature !== signature)
                      retry.current = { signature, key: createRecordId() };
                    if (
                      await send({
                        action: "grant",
                        peer,
                        amount,
                        date,
                        note,
                        key: retry.current.key,
                      })
                    ) {
                      retry.current.signature = "";
                      setAmount("");
                      setNote("");
                    }
                  }}
                >
                  <label>
                    Сома, ₸
                    <input
                      required
                      inputMode="decimal"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                  <label>
                    Күн
                    <input
                      required
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                  <label>
                    Түсініктеме
                    <input
                      required
                      maxLength={2000}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  <button className="button button-primary" disabled={busy}>
                    Виртуалды қаражат бөлу
                  </button>
                </form>
              )}
              <h3>Бөлу тарихы</h3>
              {person.grants.length ? (
                person.grants.map((g, i) => (
                  <p key={i}>
                    {g.date} · {money(g.amount)} · {g.note}
                  </p>
                ))
              ) : (
                <p>Қаражат әлі бөлінбеген.</p>
              )}
            </>
          )}
          {panel === "Аналитика" && (
            <>
              <div className="form-stack">
                <label>
                  Басталуы
                  <input
                    type="date"
                    value={from}
                    max={to || undefined}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                </label>
                <label>
                  Аяқталуы
                  <input
                    type="date"
                    value={to}
                    min={from || undefined}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </label>
                <label>
                  Санат
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="">Барлығы</option>
                    {[...new Set(ops.map((x) => x.category))].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Кезең
                  <select
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                  >
                    <option value="day">Күн</option>
                    <option value="week">Апта</option>
                    <option value="month">Ай</option>
                  </select>
                </label>
              </div>
              <h3>Кезең бойынша</h3>
              {bars(times)}
              <h3>Санат бойынша</h3>
              {bars(groups)}
            </>
          )}
          {panel === "Хабарламалар" && (
            <>
              {chat.map((m) => (
                <article key={m.id} className="border-b py-2">
                  <small>
                    {m.fromAdmin ? "Әкімші" : "Пайдаланушы"} ·{" "}
                    {m.advice ? "Қаржылық кеңес · " : ""}
                    {m.readAt ? "Оқылды" : "Оқылмаған"}
                  </small>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                </article>
              ))}
              {!chat.length && <p>Хабарлама жоқ.</p>}
              {linked &&
                chat.some((m) => !m.readAt && m.fromAdmin !== admin) && (
                  <button
                    className="button button-outline"
                    disabled={busy}
                    onClick={() => void send({ action: "read", peer })}
                  >
                    Оқылды деп белгілеу
                  </button>
                )}
              {linked && (
                <form
                  className="form-stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (
                      await send({
                        action: "message",
                        peer,
                        note: message,
                        advice,
                      })
                    )
                      setMessage("");
                  }}
                >
                  <label>
                    Хабарлама
                    <textarea
                      required
                      maxLength={2000}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </label>
                  {admin && (
                    <label>
                      <input
                        type="checkbox"
                        checked={advice}
                        onChange={(e) => setAdvice(e.target.checked)}
                      />{" "}
                      Қаржылық кеңес
                    </label>
                  )}
                  <button
                    className="button button-primary"
                    disabled={busy || !message.trim()}
                  >
                    Жіберу
                  </button>
                </form>
              )}
            </>
          )}
          {panel === "Есептер" && (
            <div className="flex flex-wrap gap-2">
              <button
                className="button button-outline"
                disabled={!person || busy}
                onClick={() => person && report([person])}
              >
                Жеке есеп · CSV
              </button>
              {admin && (
                <button
                  className="button button-outline"
                  disabled={!rows.length || busy}
                  onClick={() => report(rows)}
                >
                  Жалпы есеп · CSV
                </button>
              )}
            </div>
          )}
        </section>}
      </div>
    </div>
  );
}
