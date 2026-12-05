import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getMemberships, requireIdentity } from "@/lib/workspace";
import { signOut } from "../actions";

export const metadata: Metadata = { title: "Acesso indisponível" };

export default async function BlockedWorkspacePage() {
  await requireIdentity();
  const memberships = await getMemberships();
  if (memberships.some(({ organization, status }) => status === "active" && organization.status === "active")) redirect("/dashboard");
  if (!memberships.length) redirect("/onboarding");

  return (
    <>
      <h1>Acesso indisponível</h1>
      <p className="access-description">Sua conta está ativa, mas o acesso às lojas vinculadas está suspenso. Entre em contato com o proprietário da loja.</p>
      <form action={signOut} className="access-footer"><button type="submit" className="access-button access-button-secondary">Sair da conta</button></form>
    </>
  );
}
