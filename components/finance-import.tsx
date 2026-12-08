"use client";

import { useState } from "react";
import { STORAGE_KEY } from "@/lib/finance";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";
import { useFinance } from "./finance-provider";

export function FinanceImport() {
  const { data, importLocal, notify } = useFinance();
  const { t } = useI18n();
  const [browserCopy] = useState(() => {
    try { return localStorage.getItem(STORAGE_KEY) !== null; } catch { return false; }
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  if (data.revision !== 0 || !browserCopy) return null;

  async function run() {
    setPending(true);
    const failure = await importLocal();
    setPending(false);
    setError(failure);
    if (!failure) notify(t("authImported"));
  }

  return (
    <details className="panel mb-4">
      <summary>{t("authImport")}</summary>
      <p className="text-muted mt-3">{t("authImportHint")}</p>
      <button className="button button-outline mt-3" type="button" disabled={pending}
        onClick={() => void run()}>{t("authImportBrowser")}</button>
      {error && <p className="form-error" role="alert">{t(error)}</p>}
    </details>
  );
}
