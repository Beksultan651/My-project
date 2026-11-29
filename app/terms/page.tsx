"use client";
import { useI18n } from "@/components/i18n-provider";
import { PageHeading } from "@/components/ui";

export default function Terms() {
  const { t } = useI18n();
  return <div className="space-y-4"><PageHeading title={t("termsTitle")} /><section className="panel space-y-3">
    <p>{t("legalReview")}</p><p>{t("termsSummary")}</p><p>{t("investingDisclaimer")}</p>
  </section></div>;
}
