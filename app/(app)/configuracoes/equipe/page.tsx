import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MailPlus, UsersRound } from "lucide-react";
import { requirePermission, roleLabels, type Role } from "@/lib/workspace";
import { createInvitation, revokeInvitation, updateMember } from "../actions";
import { SettingsForm } from "../settings-form";

export const metadata: Metadata = { title: "Equipe e permissões" };

const assignableRoles: Exclude<Role, "owner">[] = ["manager", "finance", "seller", "stock"];
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

type Member = { user_id: string; name: string | null; email: string | null; role: Role; status: string };
type Invitation = { id: string; email: string; role: Role; expires_at: string; accepted_at: string | null; revoked_at: string | null };

function RoleOptions() {
  return assignableRoles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>);
}

export default async function TeamPage() {
  const { supabase, organization } = await requirePermission("team");
  const results = await Promise.all([
    supabase.rpc("list_organization_members", { p_organization_id: organization.id }),
    supabase.from("organization_invitations").select("id,email,role,expires_at,accepted_at,revoked_at")
      .eq("organization_id", organization.id).order("created_at", { ascending: false }).limit(40),
  ]);
  const members = (results[0].data ?? []) as Member[];
  const invitations = (results[1].data ?? []) as Invitation[];
  const now = new Date();

  return (
    <>
      <Link href="/configuracoes" className="trama-settings-back"><ArrowLeft aria-hidden="true" /> Configurações</Link>
      <header className="page-heading"><div><h1>Equipe e permissões</h1><p>Convide colaboradores e ajuste o acesso à loja.</p></div></header>
      <section className="card trama-settings-card">
        <h2><MailPlus aria-hidden="true" /> Convidar colaborador</h2>
        <SettingsForm action={createInvitation} label="Gerar convite">
          <div className="trama-settings-pair">
            <label className="field">E-mail<input type="email" name="email" autoComplete="off" maxLength={254} required /></label>
            <label className="field">Função<select name="role" defaultValue="seller"><RoleOptions /></select></label>
          </div>
        </SettingsForm>
      </section>
      <section className="card trama-settings-card">
        <h2><UsersRound aria-hidden="true" /> Membros</h2>
        {results[0].error && <p role="alert">Não foi possível carregar os membros.</p>}
        <ul className="trama-settings-list">
          {members.map((member) => (
            <li key={member.user_id}>
              <div><strong>{member.name || member.email || "Colaborador"}</strong>{member.name && <small>{member.email}</small>}</div>
              {member.role === "owner" ? <span className="trama-settings-tag">{roleLabels.owner}</span> : (
                <SettingsForm action={updateMember} label="Salvar" compact>
                  <input type="hidden" name="userId" value={member.user_id} />
                  <label className="field"><span className="sr-only">Função de {member.name ?? member.email}</span><select name="role" defaultValue={member.role}><RoleOptions /></select></label>
                  <label className="field"><span className="sr-only">Acesso de {member.name ?? member.email}</span><select name="status" defaultValue={member.status}><option value="active">Ativo</option><option value="inactive">Inativo</option></select></label>
                </SettingsForm>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="card trama-settings-card">
        <h2>Convites recentes</h2>
        {results[1].error ? <p role="alert">Não foi possível carregar os convites.</p> : !invitations.length && <p className="muted">Nenhum convite criado.</p>}
        <ul className="trama-settings-list">
          {invitations.map((invite) => {
            const expiry = new Date(invite.expires_at);
            const status = invite.accepted_at ? "Aceito" : invite.revoked_at ? "Revogado" : expiry < now ? "Expirado" : "Pendente";
            return (
              <li key={invite.id}>
                <div><strong>{invite.email}</strong><small>{roleLabels[invite.role]} · Vence em {dateFormat.format(expiry)}</small></div>
                <span className="trama-settings-tag">{status}</span>
                {status === "Pendente" && <SettingsForm action={revokeInvitation} label="Revogar" danger compact confirmMessage="Revogar este convite?"><input type="hidden" name="id" value={invite.id} /></SettingsForm>}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
