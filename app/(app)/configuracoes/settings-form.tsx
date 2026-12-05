"use client";

import { useActionState, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import type { SettingsResult } from "./actions";

export function SettingsForm({
  action,
  label,
  children,
  danger = false,
  compact = false,
  confirmMessage,
}: {
  action: (state: SettingsResult, data: FormData) => Promise<SettingsResult>;
  label: string;
  children?: ReactNode;
  danger?: boolean;
  compact?: boolean;
  confirmMessage?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  return (
    <form
      className={compact ? "trama-settings-form trama-settings-compact" : "trama-settings-form"}
      action={dispatch}
      onSubmit={confirmMessage ? (event) => { if (!window.confirm(confirmMessage)) event.preventDefault(); } : undefined}
    >
      {children}
      <button className={`button ${danger ? "button-danger" : "button-primary"}`} type="submit" disabled={pending}>
        {pending ? "Aguarde…" : label}
      </button>
      <SettingsFeedback state={state} />
      {state.invitation && <InviteLink value={state.invitation} />}
    </form>
  );
}

export function SettingsFeedback({ state }: { state: SettingsResult }) {
  return (
    <>
      {state.error && <p className="trama-settings-message trama-settings-error" role="alert">{state.error}</p>}
      {state.notice && <p className="trama-settings-message" role="status">{state.notice}</p>}
    </>
  );
}

function InviteLink({ value }: { value: string }) {
  const [copyStatus, setCopyStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus("Copiado");
    } catch {
      setCopyStatus("Selecione e copie o link");
    }
  }

  return (
    <div className="trama-invite-link">
      <label className="field">Link do convite<input readOnly value={value} onFocus={(event) => event.target.select()} /></label>
      <button type="button" className="button" onClick={copy}><Copy aria-hidden="true" /> Copiar</button>
      {copyStatus && <span role="status">{copyStatus}</span>}
    </div>
  );
}
