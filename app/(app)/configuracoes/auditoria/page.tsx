import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/workspace";

export const metadata: Metadata = { title: "Auditoria" };

const eventLabels: Record<string, string> = {
  "organization.settings_updated": "Configurações da loja atualizadas",
  "invitation.created": "Convite criado",
  "invitation.revoked": "Convite revogado",
  "invitation.accepted": "Convite aceito",
  "inventory.adjusted": "Ajuste de estoque",
  "sale.created": "Venda registrada",
  "sale.cancelled": "Venda cancelada",
  "customers.insert": "Cliente cadastrado",
  "customers.update": "Cliente atualizado",
  "organization_members.insert": "Membro incluído",
  "organization_members.update": "Acesso de membro atualizado",
  "products.insert": "Produto cadastrado",
  "products.update": "Produto atualizado",
  "product_variants.insert": "Variação cadastrada",
  "product_variants.update": "Variação atualizada",
};
const timeFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function AuditPage() {
  const { supabase, organization } = await requirePermission("team");
  const { data, error } = await supabase.from("audit_logs")
    .select("id,action,entity_type,entity_id,created_at")
    .eq("organization_id", organization.id)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <>
      <Link href="/configuracoes" className="trama-settings-back"><ArrowLeft aria-hidden="true" /> Configurações</Link>
      <header className="page-heading"><div><h1>Auditoria</h1><p>Operações registradas para {organization.name}.</p></div></header>
      <section className="card trama-settings-card">
        {error ? <p role="alert">Não foi possível carregar a auditoria.</p> : !data?.length ? <p className="muted">Ainda não há operações registradas.</p> : (
          <div className="table-scroll">
            <table className="trama-settings-table">
              <thead><tr><th scope="col">Operação</th><th scope="col">Registro</th><th scope="col">Data e hora</th></tr></thead>
              <tbody>
                {data.map((event) => (
                  <tr key={event.id}>
                    <td>{Object.hasOwn(eventLabels, event.action) ? eventLabels[event.action] : event.action}</td>
                    <td><code>{event.entity_id ?? event.entity_type}</code></td>
                    <td>{timeFormat.format(new Date(event.created_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
