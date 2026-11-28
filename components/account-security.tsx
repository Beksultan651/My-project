"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useFinance } from "./finance-provider";
import { useI18n } from "./i18n-provider";
import { Modal } from "./ui";

type Session = { current: boolean; expiresAt: string };

export function AccountSecurity() {
  const { t, locale } = useI18n();
  const { logout } = useFinance();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/auth/sessions", { signal, cache: "no-store" });
      if (!response.ok) throw new Error();
      const result = await response.json() as { items: Session[] };
      if (!signal?.aborted) setSessions(result.items);
    } catch {
      if (!signal?.aborted) setFailure(t("serverUnavailable"));
    }
  }, [t]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void refresh(controller.signal), 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [refresh]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setFailure("");
    setNotice("");
    try {
      const response = await fetch("/api/auth/sessions", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: data.get("current"), newPassword: data.get("next") }),
      });
      if (!response.ok) {
        setFailure(t(response.status === 403 ? "authInvalid" : response.status === 429 ? "authRate" : "authError"));
        return;
      }
      form.reset();
      setNotice(t("securityChanged"));
      await refresh();
    } catch {
      setFailure(t("serverUnavailable"));
    } finally {
      setBusy(false);
    }
  }

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return <section className="panel space-y-4">
    <h2>{t("securityTitle")}</h2>
    <form className="form-stack" onSubmit={save}>
      <label>{t("securityCurrentPassword")}<input required name="current" type="password" minLength={12} maxLength={128} autoComplete="current-password" /></label>
      <label>{t("securityNewPassword")}<input required name="next" type="password" minLength={12} maxLength={128} autoComplete="new-password" /></label>
      <button type="submit" className="button button-outline" disabled={busy}>{t("securityChange")}</button>
    </form>
    {failure && <p role="alert" className="form-error">{failure}</p>}
    {notice && <p role="status">{notice}</p>}
    <div>
      <h3>{t("securitySessions")}</h3>
      {sessions === null && !failure && <p role="status">{t("loading")}</p>}
      <ul className="space-y-2">
        {sessions?.map((session, index) => <li key={session.expiresAt + index}>
          {t(session.current ? "securityThisSession" : "securityOtherSession")} · {t("securitySessionExpires", { date: date.format(new Date(session.expiresAt)) })}
        </li>)}
      </ul>
    </div>
    <button type="button" className="button button-outline" disabled={busy} onClick={() => setConfirm(true)}>{t("securitySignOutAll")}</button>
    {confirm && <Modal open title={t("securitySignOutAll")} onClose={() => { if (!busy) setConfirm(false); }}>
      <p>{t("securityConfirm")}</p>
      <div className="modal-actions">
        <button type="button" className="button button-outline" disabled={busy} onClick={() => setConfirm(false)}>{t("cancel")}</button>
        <button type="button" className="button button-primary" disabled={busy} onClick={async () => {
          setBusy(true);
          if (!await logout(true)) setFailure(t("authError"));
          setConfirm(false);
          setBusy(false);
        }}>{t("securitySignOutAll")}</button>
      </div>
    </Modal>}
  </section>;
}
