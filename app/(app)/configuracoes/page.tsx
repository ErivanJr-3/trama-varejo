import Link from "next/link";
import { Building2, ChevronRight, ClipboardList, LockKeyhole, UserRound, UsersRound } from "lucide-react";
import { can, getWorkspace } from "@/lib/workspace";
import { updateOrganization, updateProfile } from "./actions";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const { supabase, user, organization, role } = await getWorkspace();
  const owner = can(role, "team");
  const displayName = typeof user.user_metadata.display_name === "string" ? user.user_metadata.display_name : "";
  const settings = owner
    ? await supabase.from("organization_settings").select("accent_color").eq("organization_id", organization.id).maybeSingle()
    : null;

  return (
    <>
      <header className="page-heading"><div><h1>Configurações</h1><p>Gerencie sua conta e as preferências da loja.</p></div></header>
      <div className="trama-settings-grid">
        <section className="card trama-settings-card">
          <h2><UserRound aria-hidden="true" /> Perfil</h2>
          <SettingsForm action={updateProfile} label="Salvar perfil">
            <label className="field">Nome de exibição<input name="name" defaultValue={displayName} autoComplete="name" required minLength={2} maxLength={100} /></label>
            <label className="field">E-mail da conta<input value={user.email ?? ""} type="email" readOnly /></label>
          </SettingsForm>
        </section>
        {owner && (
          <section className="card trama-settings-card">
            <h2><Building2 aria-hidden="true" /> Loja</h2>
            {settings?.error ? <p role="alert">Não foi possível carregar as preferências da loja.</p> : (
              <SettingsForm action={updateOrganization} label="Salvar loja">
                <label className="field">Nome da loja<input name="name" defaultValue={organization.name} required minLength={2} maxLength={120} /></label>
                <label className="field">Cor de destaque<input type="color" name="accentColor" className="trama-settings-color" defaultValue={settings?.data?.accent_color ?? "#6552d9"} /></label>
              </SettingsForm>
            )}
          </section>
        )}
      </div>
      <nav className="card trama-settings-links" aria-label="Mais configurações">
        <Link href="/configuracoes/seguranca"><LockKeyhole aria-hidden="true" /> <span>Segurança da conta</span><ChevronRight aria-hidden="true" /></Link>
        {owner && <Link href="/configuracoes/equipe"><UsersRound aria-hidden="true" /> <span>Equipe e permissões</span><ChevronRight aria-hidden="true" /></Link>}
        {owner && <Link href="/configuracoes/auditoria"><ClipboardList aria-hidden="true" /> <span>Auditoria</span><ChevronRight aria-hidden="true" /></Link>}
      </nav>
    </>
  );
}
