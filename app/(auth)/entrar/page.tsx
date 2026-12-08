import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { demoAvailable, invitationToken, withInvitation } from "@/lib/auth-flow";
import { authConfigured } from "@/lib/auth";
import { signIn, signInDemo } from "../actions";
import { AuthForm } from "../form";

export const metadata: Metadata = { title: "Entrar" };

const notices: Record<string, string> = {
  config: "A configuração da autenticação está pendente.",
  configuracao: "A configuração da autenticação está pendente.",
  demo: "A conta de demonstração está indisponível no momento.",
  link: "Este link já foi usado ou expirou. Solicite um novo link.",
  confirmado: "E-mail confirmado. Entre com sua senha.",
  senha: "Senha atualizada. Entre com sua nova senha.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ convite?: string; aviso?: string }> }) {
  const params = await searchParams;
  const invite = invitationToken(params.convite);
  const configured = authConfigured();
  const message = !configured ? notices.config : params.aviso && Object.hasOwn(notices, params.aviso) ? notices[params.aviso] : null;

  return (
    <>
      <h1>Bem-vindo à Trama</h1>
      <p className="access-description">Entre para acessar o painel da sua loja.</p>
      {message && <p className="access-message access-notice" role="status">{message}</p>}
      <AuthForm action={signIn} label="Entrar" disabled={!configured}>
        {invite && <input type="hidden" name="convite" value={invite} />}
        <label className="access-field">
          E-mail
          <input name="email" type="email" autoComplete="username" maxLength={254} placeholder="voce@sualoja.com" required />
        </label>
        <label className="access-field">
          Senha
          <input name="password" type="password" autoComplete="current-password" maxLength={128} required />
        </label>
        <Link className="access-forgot" href="/recuperar">Esqueceu a senha?</Link>
      </AuthForm>
      {demoAvailable() && (
        <form action={signInDemo} className="access-demo">
          <button className="access-button access-button-secondary" type="submit">
            Explorar demonstração <ArrowRight size={17} aria-hidden="true" />
          </button>
        </form>
      )}
      <p className="access-footer">Ainda sem conta? <Link href={withInvitation("/cadastro", invite)}>Criar conta</Link></p>
    </>
  );
}
