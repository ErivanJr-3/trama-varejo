import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { ActionForm } from "@/components/commerce/form"
import { PageHeading, QueryError, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/operations/operations.module.css"
import { dateLabel, money } from "@/lib/commerce/format"
import { closePurchase } from "@/lib/operations/actions"
import { canManageSuppliers, canReadPayables, canReadSuppliers, canReceivePurchases, purchaseColumns, type Purchase } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

type Item = {
  id: string; variant_id: string; quantity: number; unit_cost_cents: number
  product_variants: { product_id: string; sku: string; color: string; size: string; products: { name: string } | null } | null
}

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ supabase, organization, role }, { id }] = await Promise.all([getWorkspace(), params])
  if (!canReadSuppliers(role) || !z.guid().safeParse(id).success) notFound()
  const [purchase, items, expense] = await Promise.all([
    supabase.from("purchase_orders").select(purchaseColumns).eq("organization_id", organization.id).eq("id", id).returns<Purchase[]>().maybeSingle(),
    supabase.from("purchase_order_items").select("id,variant_id,quantity,unit_cost_cents,product_variants(product_id,sku,color,size,products(name))")
      .eq("organization_id", organization.id).eq("purchase_order_id", id).order("id").returns<Item[]>(),
    canReadPayables(role) ? supabase.from("payables").select("id").eq("organization_id", organization.id).eq("purchase_order_id", id).maybeSingle() : null,
  ])
  if (purchase.error) return <QueryError />
  if (!purchase.data) notFound()
  const order = purchase.data
  return <div className="grid gap-4">
    <PageHeading title={`Compra #${order.number}`} back={{ href: "/compras", label: "Compras" }}
      actions={<><Status value={order.status} />{expense?.data && <Link className="button" href={`/despesas/${expense.data.id}`}>Ver conta a pagar</Link>}</>} />
    <Section title="Dados do pedido">
      <dl className={styles.details}>
        <div><dt>Fornecedor</dt><dd><Link className="text-(--accent)" href={`/fornecedores/${order.supplier_id}`}>{order.suppliers?.name ?? "Fornecedor"}</Link></dd></div>
        <div><dt>Previsão de entrega</dt><dd>{dateLabel(order.expected_on)}</dd></div>
        <div><dt>Vencimento</dt><dd>{dateLabel(order.due_on)}</dd></div>
        <div><dt>Recebido em</dt><dd>{dateLabel(order.received_at)}</dd></div>
        <div><dt>Total da compra</dt><dd>{money(order.total_cents)}</dd></div>
      </dl>
    </Section>
    <Section title="Variações do pedido">
      {items.error ? <QueryError /> : <Table labels={["Produto", "SKU", "Quantidade", "Custo unitário", "Subtotal"]}>
        {items.data.map(item => <tr key={item.id}>
          <td>{item.product_variants?.products?.name || "Variação"}{item.product_variants && <span className="muted block">{item.product_variants.color} · {item.product_variants.size}</span>}</td>
          <td>{item.product_variants?.sku ?? "—"}</td><td>{item.quantity}</td>
          <td>{money(item.unit_cost_cents)}</td><td>{money(item.quantity * item.unit_cost_cents)}</td>
        </tr>)}
      </Table>}
    </Section>
    {order.status === "pending" && canReceivePurchases(role) &&
      <Section title="Recebimento de mercadorias" description="A confirmação registra a entrada no estoque e lança uma conta a pagar.">
        <ActionForm workspaceId={organization.id} action={closePurchase} submitLabel="Confirmar recebimento"
          confirm="Confirma que todas as mercadorias deste pedido foram recebidas?">
          <input type="hidden" name="id" value={id} /><input type="hidden" name="cancel" value="0" />
        </ActionForm>
      </Section>}
    {order.status === "pending" && canManageSuppliers(role) &&
      <Section title="Cancelar pedido" description="Use antes do recebimento de mercadorias.">
        <ActionForm workspaceId={organization.id} action={closePurchase} submitLabel="Cancelar pedido" danger confirm="Cancelar este pedido de compra?">
          <input type="hidden" name="id" value={id} /><input type="hidden" name="cancel" value="1" />
        </ActionForm>
      </Section>}
  </div>
}
