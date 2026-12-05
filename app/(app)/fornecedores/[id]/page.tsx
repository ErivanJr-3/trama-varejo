import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { Empty, PageHeading, QueryError, Section, Status, Table } from "@/components/commerce/ui"
import { SupplierForm } from "@/components/operations/forms"
import styles from "@/components/operations/operations.module.css"
import { dateLabel, money } from "@/lib/commerce/format"
import { canManageSuppliers, canReadSuppliers, purchaseColumns, supplierColumns, type Purchase, type Supplier } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ supabase, organization, role }, { id }] = await Promise.all([getWorkspace(), params])
  if (!canReadSuppliers(role) || !z.guid().safeParse(id).success) notFound()
  const [supplier, purchases] = await Promise.all([
    supabase.from("suppliers").select(supplierColumns).eq("organization_id", organization.id).eq("id", id).returns<Supplier[]>().maybeSingle(),
    supabase.from("purchase_orders").select(purchaseColumns).eq("organization_id", organization.id)
      .eq("supplier_id", id).order("number", { ascending: false }).limit(10).returns<Purchase[]>(),
  ])
  if (supplier.error) return <QueryError />
  if (!supplier.data) notFound()
  const item = supplier.data
  return <div className="grid gap-4">
    <PageHeading title={item.name} actions={<Status value={item.status} />} back={{ href: "/fornecedores", label: "Fornecedores" }} />
    <Section title="Dados comerciais">
      {canManageSuppliers(role) ? <SupplierForm workspaceId={organization.id} supplier={item} /> :
        <dl className={styles.details}>
          <div><dt>Contato comercial</dt><dd>{item.contact_name ?? "—"}</dd></div>
          <div><dt>E-mail</dt><dd>{item.email ?? "—"}</dd></div>
          <div><dt>Telefone</dt><dd>{item.phone ?? "—"}</dd></div>
          <div><dt>Observações</dt><dd>{item.notes ?? "—"}</dd></div>
        </dl>}
    </Section>
    <Section title="Compras recentes" actions={<Link className="button" href={`/compras?fornecedor=${id}`}>Ver todas</Link>}>
      {purchases.error ? <QueryError /> : !purchases.data.length ? <Empty title="Ainda não há compras deste fornecedor" /> :
        <Table labels={["Pedido", "Previsão de entrega", "Total", "Status"]}>
          {purchases.data.map(purchase => <tr key={purchase.id}><td><Link className="text-(--accent) font-semibold" href={`/compras/${purchase.id}`}>#{purchase.number}</Link></td>
            <td>{dateLabel(purchase.expected_on)}</td><td>{money(purchase.total_cents)}</td><td><Status value={purchase.status} /></td></tr>)}
        </Table>}
    </Section>
  </div>
}
