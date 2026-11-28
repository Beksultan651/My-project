"use client";

import { useI18n } from "@/components/i18n-provider";

export default function AppError({ reset }: { reset: () => void }) {
  const { t } = useI18n();
  return <section className="panel empty-state" role="alert">
    <h2>{t("unexpectedError")}</h2>
    <button type="button" className="button button-primary" onClick={reset}>{t("retryPage")}</button>
  </section>;
}
