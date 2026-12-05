"use client";

import Image from "next/image";
import { useActionState } from "react";
import { startMfaEnrollment, verifyEnrollment } from "../actions";
import { SettingsFeedback, SettingsForm } from "../settings-form";

export function Enrollment() {
  const [state, start, pending] = useActionState(startMfaEnrollment, {});
  if (!state.enrollment) {
    return (
      <form className="trama-settings-form" action={start}>
        <button className="button button-primary" type="submit" disabled={pending}>{pending ? "Aguarde…" : "Configurar autenticador"}</button>
        <SettingsFeedback state={state} />
      </form>
    );
  }
  const { factorId, qrCode, secret } = state.enrollment;
  return (
    <div className="trama-mfa-enrollment">
      <p className="muted">Leia o código QR com seu aplicativo autenticador e informe o código gerado.</p>
      <Image src={qrCode} alt="Código QR do seu autenticador pessoal" width={170} height={170} unoptimized />
      <details><summary>Usar chave de configuração manual</summary><code>{secret}</code></details>
      <SettingsForm action={verifyEnrollment} label="Ativar autenticação em duas etapas">
        <input type="hidden" name="factorId" value={factorId} />
        <label className="field">Código do autenticador<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required /></label>
      </SettingsForm>
    </div>
  );
}
