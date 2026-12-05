import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { invitationToken, verificationPath, withInvitation } from "@/lib/auth-flow";
import { getIdentity } from "@/lib/workspace";
import { acceptInvitation } from "../actions";
import { AuthForm } from "../form";

export const metadata: Metadata = { title: "Convite de equipe" };

export default async function InvitationPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = invitationToken((await searchParams).token);
  const current = await getIdentity();
  if (!token) {
    return <><h1>Convite indisponível</h1><p className="access-description">Solicite um novo link ao proprietário da loja.</p><Link href="/entrar">Entrar</Link></>;
  }
  if (current?.needsMfa) redirect(verificationPath("convite", token));
  if (!current) {
    return (
      <>
        <h1>Convite de equipe</h1>
        <p className="access-description">Entre ou crie sua conta com o e-mail que recebeu o convite.</p>
        <Link className="access-button access-link-button" href={withInvitation("/entrar", token)}>Entrar</Link>
        <p className="access-footer"><Link href={withInvitation("/cadastro", token)}>Criar conta</Link></p>
      </>
    );
  }
  return (
    <>
      <h1>Aceitar convite</h1>
      <p className="access-description">Você está entrando com {current.user.email}. O convite precisa ter sido enviado para este endereço.</p>
      <AuthForm action={acceptInvitation} label="Entrar na equipe"><input type="hidden" name="token" value={token} /></AuthForm>
      <p className="access-footer"><Link href="/dashboard">Ir para o painel</Link></p>
    </>
  );
}
