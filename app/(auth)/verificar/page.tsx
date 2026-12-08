import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { destinationPath, invitationToken, mfaPendingCookie, withInvitation } from "@/lib/auth-flow";
import { getIdentity } from "@/lib/workspace";
import { signOut, verifyMfa } from "../actions";
import { AuthForm } from "../form";

export const metadata: Metadata = { title: "Verificar acesso" };

export default async function VerificationPage({ searchParams }: { searchParams: Promise<{ convite?: string }> }) {
  const params = await searchParams;
  const invite = invitationToken(params.convite);
  const current = await getIdentity();
  const pending = (await cookies()).has(mfaPendingCookie);
  if (!current && !pending) redirect(withInvitation("/entrar", invite));
  if (current && !current.needsMfa) redirect(destinationPath(invite));

  return (
    <>
      <h1>Verifique seu acesso</h1>
      <p className="access-description">Informe o código de seis dígitos do seu aplicativo autenticador.</p>
      <AuthForm action={verifyMfa} label="Verificar">
        {invite && <input type="hidden" name="convite" value={invite} />}
        <label className="access-field">
          Código de segurança
          <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" placeholder="000000" required />
        </label>
      </AuthForm>
      <details className="access-footer">
        <summary className="access-text-button">Usar código de recuperação</summary>
        <AuthForm action={verifyMfa} label="Verificar código de recuperação">
          <input type="hidden" name="method" value="backup" />
          {invite && <input type="hidden" name="convite" value={invite} />}
          <label className="access-field">
            Código de recuperação
            <input name="code" type="text" autoComplete="off" maxLength={32} required />
          </label>
        </AuthForm>
      </details>
      <form action={signOut} className="access-footer"><button type="submit" className="access-text-button">Sair da conta</button></form>
    </>
  );
}
