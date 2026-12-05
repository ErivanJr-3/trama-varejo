"use client";

import { useActionState, type ReactNode } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import type { AuthResult } from "./actions";

type FormProps = {
  action: (state: AuthResult, data: FormData) => Promise<AuthResult>;
  label: string;
  children: ReactNode;
  disabled?: boolean;
};

export function AuthForm({ action, label, children, disabled = false }: FormProps) {
  const [state, dispatch, pending] = useActionState(action, {});
  return (
    <form className="access-form" action={dispatch}>
      {children}
      {state.error && <p className="access-message access-error" role="alert">{state.error}</p>}
      {state.notice && <p className="access-message access-notice" role="status">{state.notice}</p>}
      <button className="access-button" type="submit" disabled={disabled || pending}>
        {pending ? "Aguarde…" : label}
        {pending ? <LoaderCircle className="access-spinner" size={17} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}
      </button>
    </form>
  );
}

export function PasswordFields() {
  return (
    <>
      <label className="access-field">
        Senha
        <input name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required aria-describedby="password-hint" />
        <small id="password-hint">Use pelo menos 12 caracteres.</small>
      </label>
      <label className="access-field">
        Confirmar senha
        <input name="confirmation" type="password" minLength={12} maxLength={128} autoComplete="new-password" required />
      </label>
    </>
  );
}
