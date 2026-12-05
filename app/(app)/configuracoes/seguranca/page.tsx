import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, KeyRound, Monitor, ShieldCheck } from "lucide-react";
import { getWorkspace } from "@/lib/workspace";
import { disconnectOtherSessions, removeMfa } from "../actions";
import { SettingsForm } from "../settings-form";
import { Enrollment } from "./mfa-enrollment";

export const metadata: Metadata = { title: "Segurança da conta" };

type Session = { is_current: boolean; user_agent: string | null; started_at: string; last_seen_at: string };
const timeFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function deviceLabel(userAgent: string | null) {
  const userAgentString = userAgent ?? "";
  const browser = userAgentString.includes("Edg/") ? "Edge"
    : userAgentString.includes("Firefox/") ? "Firefox"
    : userAgentString.includes("Chrome/") ? "Chrome"
    : userAgentString.includes("Safari/") ? "Safari"
    : "Navegador";
  const operatingSystem = /iPhone|iPad/.test(userAgentString) ? "iOS"
    : userAgentString.includes("Android") ? "Android"
    : userAgentString.includes("Windows") ? "Windows"
    : userAgentString.includes("Mac OS") ? "macOS"
    : userAgentString.includes("Linux") ? "Linux"
    : null;
  return operatingSystem ? `${browser} em ${operatingSystem}` : browser;
}

export default async function SecurityPage() {
  const { supabase } = await getWorkspace();
  const [factors, sessionResult] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.rpc("list_my_sessions"),
  ]);
  const activeFactors = factors.data?.totp ?? [];
  const sessions = (sessionResult.data ?? []) as Session[];

  return (
    <>
      <Link href="/configuracoes" className="trama-settings-back"><ArrowLeft aria-hidden="true" /> Configurações</Link>
      <header className="page-heading"><div><h1>Segurança da conta</h1><p>Gerencie autenticação, senha e sessões ativas.</p></div></header>
      <section className="card trama-settings-card">
        <h2><ShieldCheck aria-hidden="true" /> Autenticação em duas etapas</h2>
        <p className="muted">Exija um código de um aplicativo autenticador no próximo acesso.</p>
        {factors.error ? <p role="alert">Não foi possível consultar os autenticadores.</p> : activeFactors.length ? (
          <>
            <p className="trama-settings-tag">Ativa</p>
            {activeFactors.map((factor) => (
              <details key={factor.id}>
                <summary>Remover {factor.friendly_name ?? "autenticador"}</summary>
                <SettingsForm action={removeMfa} label="Remover autenticador" danger>
                  <input type="hidden" name="factorId" value={factor.id} />
                  <label className="field">Código atual<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required /></label>
                </SettingsForm>
              </details>
            ))}
          </>
        ) : <Enrollment />}
      </section>
      <section className="card trama-settings-card">
        <h2><KeyRound aria-hidden="true" /> Senha</h2>
        <p className="muted">Receba um link no e-mail da conta para definir uma nova senha.</p>
        <Link href="/recuperar" className="button">Solicitar alteração de senha</Link>
      </section>
      <section className="card trama-settings-card">
        <h2><Monitor aria-hidden="true" /> Sessões</h2>
        {sessionResult.error ? <p role="alert">Não foi possível consultar as sessões.</p> : (
          <ul className="trama-settings-list">
            {sessions.map((session, index) => (
              <li key={`${session.started_at}-${index}`}>
                <div><strong>{deviceLabel(session.user_agent)}</strong><small>Início em {timeFormat.format(new Date(session.started_at))}</small></div>
                {session.is_current && <span className="trama-settings-tag">Sessão atual</span>}
              </li>
            ))}
          </ul>
        )}
        {sessions.some((session) => !session.is_current) && (
          <SettingsForm action={disconnectOtherSessions} label="Encerrar outras sessões" danger confirmMessage="Encerrar todas as outras sessões da conta?" />
        )}
      </section>
    </>
  );
}
