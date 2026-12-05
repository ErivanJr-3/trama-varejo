import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";
import { SettingsForm } from "@/app/(app)/configuracoes/settings-form";
import { Brand } from "@/components/brand";
import { dateTimeLabel, money } from "@/lib/dashboard/format";
import { requirePlatformAdministrator } from "./access";
import { assignOrganizationPlan, changeOrganizationStatus, managePlan } from "./actions";
import "../(app)/configuracoes/settings.css";

export const metadata: Metadata = {
  title: "Administração da Trama",
  robots: { index: false, follow: false },
};

const statuses = {
  active: { label: "Ativa", tone: "positive" },
  suspended: { label: "Suspensa", tone: "warning" },
  cancelled: { label: "Cancelada", tone: "negative" },
} as const;
const auditActions: Record<string, string> = {
  organization_status: "Alteração de status",
  save_plan: "Atualização de plano",
  assign_plan: "Atribuição de plano",
};
const pageSize = 25;

type Plan = { code: string; name: string; trial_days: number; monthly_price_cents: number | null };
type Organization = { id: string; name: string; slug: string; status: keyof typeof statuses; plan_code: string | null; trial_ends_at: string | null };
type Data = {
  total: number;
  organizations: Organization[];
  plans: Plan[];
  audit: { id: string; action: string; reason: string; created_at: string; organization: string | null }[];
};

export default async function PlatformPage({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const [supabase, params] = await Promise.all([requirePlatformAdministrator(), searchParams]);
  const requested = Number(params.pagina);
  const page = Number.isInteger(requested) && requested >= 1 && requested <= 40_001 ? requested : 1;
  const { data, error } = await supabase.rpc("platform_overview", { p_offset: (page - 1) * pageSize });
  if (error || !data) throw new Error("Não foi possível consultar a administração da plataforma.");
  const overview = data as Data;
  const pageCount = Math.max(1, Math.ceil(overview.total / pageSize));
  const planNames = new Map(overview.plans.map(plan => [plan.code, plan.name]));

  return (
    <>
      <header className="border-b border-(--line) bg-(--surface)">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-7">
          <Link href="/" aria-label="Trama"><Brand /></Link>
          <form action={signOut}><button className="button" type="submit">Sair</button></form>
        </div>
      </header>
      <main id="conteudo" className="mx-auto max-w-6xl px-4 py-7 sm:px-7">
        <div className="page-heading">
          <div>
            <h1 className="flex items-center gap-2"><ShieldCheck aria-hidden="true" /> Administração da plataforma</h1>
            <p>Consulte organizações, configure planos e acompanhe alterações.</p>
          </div>
        </div>
        <section className="card mb-5" aria-labelledby="platform-organizations">
          <div className="p-4">
            <h2 id="platform-organizations" className="text-lg font-extrabold">Organizações</h2>
            <p className="muted">{overview.total === 1 ? "1 organização cadastrada" : `${overview.total} organizações cadastradas`}</p>
          </div>
          {overview.organizations.length ? <div className="table-scroll"><table>
            <thead><tr><th>Loja</th><th>Status</th><th>Plano e período de teste</th><th>Ações</th></tr></thead>
            <tbody>{overview.organizations.map(org => <tr key={org.id}>
              <td><strong>{org.name}</strong><p className="muted">{org.slug}</p></td>
              <td><span className={`badge badge-${statuses[org.status].tone}`}>{statuses[org.status].label}</span></td>
              <td>{planNames.get(org.plan_code ?? "") ?? "Sem plano"}
                {org.trial_ends_at && <p className="muted">Teste até {dateTimeLabel(org.trial_ends_at)}</p>}
              </td>
              <td>
                <details className="mb-2 min-w-48">
                  <summary className="font-semibold">Alterar status</summary>
                  <SettingsForm action={changeOrganizationStatus} label="Salvar status" confirmMessage="Confirma a mudança de acesso desta organização?">
                    <input type="hidden" name="organizationId" value={org.id} />
                    <input type="hidden" name="expected" value={org.status} />
                    <label className="field">Status<select name="status" defaultValue={org.status}>
                      {Object.entries(statuses).map(([key, status]) => <option key={key} value={key}>{status.label}</option>)}
                    </select></label>
                    <Reason />
                  </SettingsForm>
                </details>
                <details className="min-w-48">
                  <summary className="font-semibold">Atribuir plano</summary>
                  <SettingsForm action={assignOrganizationPlan} label="Salvar plano">
                    <input type="hidden" name="organizationId" value={org.id} />
                    <label className="field">Plano<select name="code" defaultValue={org.plan_code ?? ""} required>
                      <option value="" disabled>Selecione um plano</option>
                      {overview.plans.map(plan => <option key={plan.code} value={plan.code}>{plan.name}</option>)}
                    </select></label>
                    <Reason />
                  </SettingsForm>
                </details>
              </td>
            </tr>)}</tbody>
          </table></div> : <p className="empty-state">Nenhuma organização nesta página.</p>}
          {pageCount > 1 && <nav className="flex items-center justify-end gap-2 border-t border-(--line) p-3" aria-label="Paginação">
            {page > 1 && <Link href={`/admin-plataforma?pagina=${page - 1}`} className="button">Anterior</Link>}
            <span className="muted">Página {page} de {pageCount}</span>
            {page < pageCount && <Link href={`/admin-plataforma?pagina=${page + 1}`} className="button">Próxima</Link>}
          </nav>}
        </section>
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="card self-start p-4" aria-labelledby="platform-plans">
            <h2 id="platform-plans" className="mb-2 text-lg font-extrabold">Planos</h2>
            <ul className="mb-4 grid gap-1">{overview.plans.map(plan => <li key={plan.code} className="flex flex-wrap justify-between gap-2 border-b border-(--line) py-2">
              <span><strong>{plan.name}</strong> <code className="muted">{plan.code}</code></span>
              <span className="muted">{plan.trial_days} dias de teste · {plan.monthly_price_cents === null ? "Preço a definir" : `${money(plan.monthly_price_cents)}/mês`}</span>
            </li>)}</ul>
            <details>
              <summary className="font-semibold">Criar ou editar plano</summary>
              <SettingsForm action={managePlan} label="Salvar configuração">
                <label className="field">Código<input name="code" required minLength={2} maxLength={32} pattern="[a-z][a-z0-9_\-]{1,31}" placeholder="exemplo" />
                  <small>Use o mesmo código para editar um plano existente.</small>
                </label>
                <label className="field">Nome<input name="name" required minLength={2} maxLength={80} /></label>
                <label className="field">Dias de teste<input name="trialDays" type="number" required min={0} max={365} /></label>
                <label className="field">Preço mensal em reais<input name="monthlyPrice" inputMode="decimal" maxLength={10} placeholder="0,00" />
                  <small>O preço cadastrado serve como referência comercial.</small>
                </label>
                <Reason />
              </SettingsForm>
            </details>
          </section>
          <section className="card self-start p-4" aria-labelledby="platform-audit">
            <h2 id="platform-audit" className="mb-2 text-lg font-extrabold">Auditoria da plataforma</h2>
            {overview.audit.length ? <ol className="grid gap-2">{overview.audit.map(entry => <li key={entry.id} className="border-b border-(--line) pb-2">
              <strong>{auditActions[entry.action] ?? entry.action}{entry.organization && ` · ${entry.organization}`}</strong>
              <p>{entry.reason}</p>
              <time className="muted" dateTime={entry.created_at}>{dateTimeLabel(entry.created_at)}</time>
            </li>)}</ol> : <p className="muted">Aguardando a primeira alteração.</p>}
          </section>
        </div>
      </main>
    </>
  );
}

function Reason() {
  return <label className="field mt-2">Justificativa<textarea name="reason" required minLength={8} maxLength={300} rows={2} /></label>;
}
