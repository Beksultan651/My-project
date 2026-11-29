"use client";
import { useI18n } from "@/components/i18n-provider";
import { PageHeading } from "@/components/ui";

export default function Privacy() {
  const { t } = useI18n();
  return <div className="space-y-4"><PageHeading title={t("privacyTitle")} /><section className="panel space-y-3">
    <p>{t("legalReview")}</p><p>{t("privacySummary")}</p><p>{t("privacyConsent")}</p>
  </section></div>;
}
