import Link from "next/link"
import { FileText, Plus } from "lucide-react"
import { notFound } from "next/navigation"
import { z } from "zod"
import { can, getWorkspace } from "@/lib/workspace"
import { cancelSale } from "@/lib/commerce/actions"
import { canCancelSale, canCreateSale, canManageFinance, canReadSales } from "@/lib/commerce/roles"
import { dateLabel, money, paymentLabel, paymentStatus } from "@/lib/commerce/format"
import { ActionForm } from "@/components/commerce/form"
import { TextField } from "@/components/commerce/fields"
import { PrintButton } from "@/components/commerce/print-button"
import { Empty, PageHeading, QueryError, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"

type Sale = {
  id: string; number: number; customer_id: string | null; total_cents: number; discount_cents: number
  status: string; payment_method: string; created_at: string; customers: { name: string } | null
}
type SaleItem = {
  id: string; quantity: number; unit_price_cents: number
  product_variants: { sku: string; color: string | null; size: string | null; products: { name: string } | null } | null
}
type Receivable = {
  id: string; amount_cents: number; installment_number: number; due_date: string; status: string; paid_at: string | null
}

export default async function SalePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ supabase, organization, role }, { id }] = await Promise.all([getWorkspace(), params])
  if (!canReadSales(role) || !z.guid().safeParse(id).success) notFound()
  const [sale, items, receivables] = await Promise.all([
    supabase.from("sales").select("id,number,customer_id,total_cents,discount_cents,status,payment_method,created_at,customers(name)")
      .eq("organization_id", organization.id).eq("id", id).returns<Sale[]>().maybeSingle(),
    supabase.from("sale_items").select("id,quantity,unit_price_cents,product_variants(sku,color,size,products(name))")
      .eq("organization_id", organization.id).eq("sale_id", id).order("id").returns<SaleItem[]>(),
    canManageFinance(role) ? supabase.from("receivables").select("id,amount_cents,installment_number,due_date,status,paid_at")
      .eq("organization_id", organization.id).eq("sale_id", id).order("installment_number").returns<Receivable[]>() : null,
  ])
  if (sale.error) return <QueryError />
  if (!sale.data) notFound()
  const row = sale.data
  return <>
    <PageHeading title={`Venda #${row.number}`} description={dateLabel(row.created_at)} back={{ href: "/vendas", label: "Vendas" }}
      actions={<><PrintButton />{canCreateSale(role) && <Link href="/pdv" className={"button button-primary " + styles.printControls}><Plus size={16} /> Nova venda</Link>}</>} />
    <div className={styles.twoColumns}>
      <div className={styles.groups}>
        <Section title="Comprovante comercial" description={organization.name} actions={<Status value={row.status} />}>
          <p className={styles.receiptCaption}>Documento de registro da compra. Sem valor fiscal.</p>
          {items.error ? <QueryError /> : items.data.length === 0 ? <Empty title="Nenhum item registrado" /> :
            <Table labels={["Produto", "Qtd.", "Preço unitário", "Subtotal"]}>
              {items.data.map(item => <tr key={item.id}>
                <td><strong>{item.product_variants?.products?.name ?? item.product_variants?.sku ?? "Variação"}</strong>
                  {item.product_variants && <span className={styles.secondary}>{[item.product_variants.sku, item.product_variants.color, item.product_variants.size].filter(Boolean).join(" · ")}</span>}
                </td>
                <td>{item.quantity}</td><td>{money(item.unit_price_cents)}</td><td>{money(item.unit_price_cents * item.quantity)}</td>
              </tr>)}
            </Table>}
        </Section>
        {receivables && <Section title="Parcelas da venda">
          {receivables.error ? <QueryError /> : receivables.data.length === 0 ? <Empty title="Nenhuma parcela registrada" /> :
            <Table labels={["Parcela", "Vencimento", "Valor", "Status", "Recebimento"]}>
              {receivables.data.map(item => <tr key={item.id}>
                <td>{item.installment_number}</td><td>{dateLabel(item.due_date)}</td><td>{money(item.amount_cents)}</td>
                <td><Status value={paymentStatus(item.status, item.due_date)} /></td>
                <td>{can(role, "finance:manage") && row.payment_method === "boleto" && item.status === "pending"
                  ? <Link className={styles.link} href={`/integracoes?receivable=${item.id}#boletos`}><FileText size={14} aria-hidden /> Boleto</Link>
                  : dateLabel(item.paid_at)}</td>
              </tr>)}
            </Table>}
        </Section>}
      </div>
      <div className={styles.groups}>
        <Section title="Resumo">
          <dl className={styles.details}>
            <div className={styles.wide}><dt>Cliente</dt><dd>{row.customer_id && row.customers
              ? <Link className={styles.link} href={`/clientes/${row.customer_id}`}>{row.customers.name}</Link> : "Consumidor final"}</dd></div>
            <div><dt>Forma de pagamento</dt><dd>{paymentLabel(row.payment_method)}</dd></div>
            <div><dt>Desconto</dt><dd>{money(row.discount_cents)}</dd></div>
            <div className={styles.wide}><dt>Total da venda</dt><dd><strong>{money(row.total_cents)}</strong></dd></div>
          </dl>
        </Section>
        {row.status === "completed" && canCancelSale(role) && <div className={styles.printControls}>
          <Section title="Cancelar venda" description="O cancelamento devolve as unidades ao estoque e é registrado na auditoria.">
            <ActionForm action={cancelSale} workspaceId={organization.id} submitLabel="Cancelar venda" danger
              confirm="Confirmar o cancelamento desta venda e a devolução de seus itens ao estoque?">
              <input type="hidden" name="id" value={row.id} />
              <TextField label="Motivo" name="reason" required minLength={3} maxLength={300} rows={3} />
            </ActionForm>
          </Section>
        </div>}
      </div>
    </div>
  </>
}
