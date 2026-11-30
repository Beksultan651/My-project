"use client";

import { Complaints } from "@/components/complaints";
import { AccountSecurity } from "@/components/account-security";
import Link from "next/link";
import { useFinance } from "@/components/finance-provider";
import { useI18n } from "@/components/i18n-provider";
import { PageHeading } from "@/components/ui";

export default function ProfilePage() {
  const { data, logout, notify } = useFinance();
  const { t } = useI18n();
  const sections = [
    { href: "/accounts", label: t("accounts"), count: data.accounts.length },
    { href: "/transactions", label: t("transactionsShort"), count: data.transactions.length },
    { href: "/goals", label: t("goals"), count: data.goals.length },
  ];

  return (
    <div className="space-y-7">
      <PageHeading title={t("myProfile")} />
      {data.initialized && data.user ? (
        <>
        <section className="panel space-y-5">
          <div>
            <p className="text-muted text-sm">{t("authUsername")}</p>
            <h2>{data.user.username}</h2>
          </div>
          <dl className="space-y-3">
            {sections.map(({ href, label, count }) => (
              <div className="flex items-center justify-between gap-3" key={href}>
                <dt><Link className="text-link" href={href}>{label}</Link></dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          <button type="button" className="button button-outline" onClick={async () => { if (!await logout()) notify(t("authLogoutError")); }}>{t("authLogout")}</button>
        </section>
        <section className="panel space-y-3"><h2>{t("ownDataExport")}</h2>
          <div className="flex flex-wrap gap-2">{(["json","csv"] as const).map(format=><a className="button button-outline" key={format} href={"/api/profile/export?format="+format} download>{t("ownDataExport")} · {format.toUpperCase()}</a>)}</div>
        </section>
        <AccountSecurity key={data.user.id}/>
        <Complaints key={data.user.id}/>
        </>
      ) : <p className="panel loading-panel" role="status">{t("loading")}</p>}
    </div>
  );
}
