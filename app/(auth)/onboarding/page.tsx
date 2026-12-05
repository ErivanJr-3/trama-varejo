import type { Metadata } from "next";
import { getMemberships, requireIdentity } from "@/lib/workspace";
import { redirect } from "next/navigation";
import { registerOrganization, signOut } from "../actions";
import { AuthForm } from "../form";

export const metadata: Metadata = { title: "Configure sua loja" };

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ nova?: string }> }) {
  await requireIdentity();
  const memberships = await getMemberships();
  if (memberships.length && (await searchParams).nova !== "1") redirect("/dashboard");

  return (
    <>
      <h1>Configure sua loja</h1>
      <p className="access-description">Escolha o nome que sua equipe verá no painel.</p>
      <AuthForm action={registerOrganization} label="Criar loja">
        <label className="access-field">Nome da loja<input name="name" type="text" autoComplete="organization" minLength={2} maxLength={120} required /></label>
      </AuthForm>
      <form action={signOut} className="access-footer"><button type="submit" className="access-text-button">Sair da conta</button></form>
    </>
  );
}
