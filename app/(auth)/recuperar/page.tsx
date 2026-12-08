import type { Metadata } from "next";
import Link from "next/link";
import { authConfigured } from "@/lib/auth";
import { authMailConfigured } from "@/lib/auth-mail";
import { sendRecovery } from "../actions";
import { AuthForm } from "../form";

export const metadata: Metadata = { title: "Recuperar acesso" };

export default function RecoveryPage() {
  const configured = authConfigured() && authMailConfigured();
  return (
    <>
      <h1>Recupere seu acesso</h1>
      <p className="access-description">Informe o e-mail da conta para receber o link de redefinição.</p>
      {!configured && <p className="access-message access-notice">O envio de e-mail ainda está indisponível.</p>}
      <AuthForm action={sendRecovery} label="Enviar link" disabled={!configured}>
        <label className="access-field">E-mail<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
      </AuthForm>
      <p className="access-footer"><Link href="/entrar">Voltar para o login</Link></p>
    </>
  );
}
