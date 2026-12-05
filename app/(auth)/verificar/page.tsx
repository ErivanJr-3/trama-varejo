import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { authDestination, destinationPath, invitationToken, withInvitation } from "@/lib/auth-flow";
import { getIdentity } from "@/lib/workspace";
import { signOut, verifyMfa } from "../actions";
import { AuthForm } from "../form";

export const metadata: Metadata = { title: "Verificar acesso" };

export default async function VerificationPage({ searchParams }: { searchParams: Promise<{ destino?: string; convite?: string }> }) {
  const params = await searchParams;
  const invite = invitationToken(params.convite);
  const destination = authDestination(params.destino, invite);
  const current = await getIdentity();
  if (!current) redirect(withInvitation("/entrar", invite));
  if (!current.needsMfa) redirect(destinationPath(destination, invite));

  return (
    <>
      <h1>Verifique seu acesso</h1>
      <p className="access-description">Informe o código de seis dígitos do seu aplicativo autenticador.</p>
      <AuthForm action={verifyMfa} label="Verificar">
        <input type="hidden" name="destino" value={destination} />
        {invite && <input type="hidden" name="convite" value={invite} />}
        <label className="access-field">
          Código de segurança
          <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" placeholder="000000" required />
        </label>
      </AuthForm>
      <form action={signOut} className="access-footer"><button type="submit" className="access-text-button">Sair da conta</button></form>
    </>
  );
}
