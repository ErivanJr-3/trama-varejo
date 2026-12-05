import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasRecoverySession, verificationPath } from "@/lib/auth-flow";
import { getIdentity } from "@/lib/workspace";
import { resetPassword } from "../actions";
import { AuthForm, PasswordFields } from "../form";

export const metadata: Metadata = { title: "Redefinir senha" };

export default async function ResetPage() {
  const current = await getIdentity();
  if (!current || !await hasRecoverySession(current.supabase)) redirect("/recuperar");
  if (current.needsMfa) redirect(verificationPath("redefinir"));

  return (
    <>
      <h1>Escolha uma nova senha</h1>
      <p className="access-description">Suas sessões serão encerradas após a alteração.</p>
      <AuthForm action={resetPassword} label="Salvar nova senha"><PasswordFields /></AuthForm>
    </>
  );
}
