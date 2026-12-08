"use client";

import { useState } from "react";
import { PageHeading } from "@/components/ui";
import { useI18n } from "@/components/i18n-provider";
import { InvestmentSimulator } from "@/components/investment-simulator";
import { parseMoney } from "@/lib/finance";
import { deposit } from "@/lib/simulation";

function DepositSimulator() {
  const { t, money } = useI18n();
  const [fields, setFields] = useState(["100000", "5000", "5", "3", "12"]);
  const [initial, contribution, rate, inflation, months] = fields;
  const result = fields.some(s => !s.trim()) ? null : deposit(
    parseMoney(initial) ?? -1, parseMoney(contribution) ?? -1, Number(rate), Number(inflation), Number(months)
  );
  const labels = [t("simDepositInitial"), t("simDepositContribution"), t("simDepositRate"), t("simDepositInflation"), t("simMonths")];
  return <section className="panel form-stack">
      {labels.map((label, i) => <label key={label}>{label}<input type={i < 2 ? "text" : "number"} inputMode="decimal"
        value={fields[i]} onChange={event => setFields(fields.map((v, j) => i === j ? event.target.value : v))}/></label>)}
      <p className="text-sm text-muted">{t("simDepositHelp")}</p>
      {result ? <div aria-live="polite" className="space-y-3">
        <p>{t("simFinal")} <strong>{money(result.balance)}</strong></p>
        <p>{t("simDepositInterest")} <strong>{money(result.interest)}</strong></p>
        <p>{t("simDepositPurchasing")} <strong>{money(result.purchasingPower)}</strong></p>
        <details><summary>{t("simDepositGrowth")}</summary><ol>{result.history.map((v, i) => <li key={i}><span>{t("simMonthLabel", { month: i })} · {money(v)}</span><progress className="w-full" aria-label={t("simMonthLabel", { month: i })} value={v} max={Math.max(1, result.balance)}/></li>)}</ol></details>
      </div> : <p role="status">{t("simDepositInvalid")}</p>}
    </section>;
}

export default function SimulationPage() {
  const { t } = useI18n();
  const [active, setActive] = useState<"deposit" | "investment">("deposit");
  return <div className="space-y-7">
    <PageHeading title={t("simulations")} description={t("simOnly")} />
    <p className="info-note">{t("investmentDisclaimer")}</p>
    <p className="info-note">{t("investingDisclaimer")}</p>
    <nav className="flex flex-wrap gap-2" aria-label={t("simulations")}>
      <button type="button" aria-pressed={active === "deposit"} className={active === "deposit" ? "button button-primary" : "button button-outline"} onClick={() => setActive("deposit")}>{t("simDeposit")}</button>
      <button type="button" aria-pressed={active === "investment"} className={active === "investment" ? "button button-primary" : "button button-outline"} onClick={() => setActive("investment")}>{t("simInvestment")}</button>
    </nav>
    <div hidden={active !== "deposit"}><DepositSimulator /></div>
    <div hidden={active !== "investment"}><InvestmentSimulator /></div>
  </div>;
}
