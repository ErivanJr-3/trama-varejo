import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { getWorkspace } from "@/lib/workspace"
import { dateLabel, money, paymentLabel, paymentStatus } from "@/lib/commerce/format"
import { canManageCustomers, canManageFinance, canReadSales } from "@/lib/commerce/roles"
import { CustomerForm, type Customer } from "@/components/commerce/customer-form"
import { Empty, PageHeading, QueryError, Section, Status, Table } from "@/components/commerce/ui"
import { IssuePortalLink } from "@/components/portal/issue-portal-link"
import styles from "@/components/commerce/commerce.module.css"

type Sale = { id: string; number: number; total_cents: number; status: string; created_at: string }
type Receivable = { id: string; amount_cents: number; due_date: string; status: string; payment_method: string }

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ supabase, organization, role }, { id }] = await Promise.all([getWorkspace(), params])
  if (!canReadSales(role) || !z.guid().safeParse(id).success) notFound()
  const [customer, sales, receivables] = await Promise.all([
    supabase.from("customers").select("id,name,email,document,phone,whatsapp,notes,status,contact_consent")
      .eq("organization_id", organization.id).eq("id", id).returns<Customer[]>().maybeSingle(),
    supabase.from("sales").select("id,number,total_cents,status,created_at")
      .eq("organization_id", organization.id).eq("customer_id", id).order("created_at", { ascending: false }).limit(15).returns<Sale[]>(),
    canManageFinance(role) ? supabase.from("receivables").select("id,amount_cents,due_date,status,payment_method")
      .eq("organization_id", organization.id).eq("customer_id", id).order("due_date", { ascending: false }).limit(15).returns<Receivable[]>() : null,
  ])
  if (customer.error) return <QueryError />
  if (!customer.data) notFound()
  const client = customer.data
  return <>
    <PageHeading title={client.name} description="Perfil e histórico do cliente" back={{ href: "/clientes", label: "Clientes" }} actions={<Status value={client.status} />} />
    <div className={styles.twoColumns}>
      <div className={styles.groups}>
        <Section title="Compras recentes">
          {sales.error ? <QueryError /> : sales.data.length === 0 ? <Empty title="Nenhuma compra registrada" /> :
            <Table labels={["Venda", "Data", "Valor", "Status"]}>
              {sales.data.map(sale => <tr key={sale.id}>
                <td><Link className={styles.link} href={`/vendas/${sale.id}`}>#{sale.number}</Link></td>
                <td>{dateLabel(sale.created_at)}</td><td>{money(sale.total_cents)}</td>
                <td><Status value={sale.status} /></td>
              </tr>)}
            </Table>}
        </Section>
        {receivables && <Section title="Parcelas recentes">
          {receivables.error ? <QueryError /> : receivables.data.length === 0 ? <Empty title="Nenhuma parcela registrada" /> :
            <Table labels={["Vencimento", "Forma", "Valor", "Status"]}>
              {receivables.data.map(row => <tr key={row.id}>
                <td>{dateLabel(row.due_date)}</td><td>{paymentLabel(row.payment_method)}</td><td>{money(row.amount_cents)}</td>
                <td><Status value={paymentStatus(row.status, row.due_date)} /></td>
              </tr>)}
            </Table>}
        </Section>}
        {client.status === "active" && ["owner", "manager", "finance"].includes(role) && (
          <Section title="Portal do cliente">
            <IssuePortalLink organizationId={organization.id} customerId={client.id} />
          </Section>
        )}
      </div>
      <Section title="Dados cadastrais">
        {canManageCustomers(role) ? <CustomerForm customer={client} workspaceId={organization.id} /> : <dl className={styles.details}>
          <div><dt>E-mail</dt><dd>{client.email ?? "—"}</dd></div>
          <div><dt>Contato</dt><dd>{client.whatsapp ?? client.phone ?? "—"}</dd></div>
          <div className={styles.wide}><dt>Comunicações autorizadas</dt><dd>{client.contact_consent ? "Sim" : "Não"}</dd></div>
        </dl>}
      </Section>
    </div>
  </>
}
