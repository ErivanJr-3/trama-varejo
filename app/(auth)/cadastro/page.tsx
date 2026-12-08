import type { Metadata } from "next";
import Link from "next/link";
import { invitationToken, withInvitation } from "@/lib/auth-flow";
import { authConfigured } from "@/lib/auth";
import { authMailConfigured } from "@/lib/auth-mail";
import { signUp } from "../actions";
import { AuthForm, PasswordFields } from "../form";

export const metadata: Metadata = { title: "Criar conta" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ convite?: string }> }) {
  const invite = invitationToken((await searchParams).convite);
  const configured = authConfigured() && authMailConfigured();
  return (
    <>
      <h1>Crie sua conta</h1>
      <p className="access-description">{invite ? "Use o endereço de e-mail que recebeu o convite." : "Configure o acesso para começar a gerenciar sua loja."}</p>
      {!configured && <p className="access-message access-notice">O cadastro por e-mail ainda está indisponível.</p>}
      <AuthForm action={signUp} label="Criar conta" disabled={!configured}>
        {invite && <input type="hidden" name="convite" value={invite} />}
        <label className="access-field">Seu nome<input name="name" type="text" autoComplete="name" minLength={2} maxLength={100} required /></label>
        <label className="access-field">E-mail<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <PasswordFields />
      </AuthForm>
      <p className="access-footer">Já possui uma conta? <Link href={withInvitation("/entrar", invite)}>Entrar</Link></p>
    </>
  );
}
