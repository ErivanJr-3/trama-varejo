import type { Metadata } from "next"
import Link from "next/link"
import { Plus } from "lucide-react"
import { notFound } from "next/navigation"
import { z } from "zod"
import { Empty, PageHeading, Pagination, QueryError, SearchBar, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"
import { dateLabel, money, pageNumber, PAGE_SIZE } from "@/lib/commerce/format"
import { canManageSuppliers, canReadSuppliers, purchaseColumns, type Purchase } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

export const metadata: Metadata = { title: "Compras" }

const statuses = { pending: "Pendente", received: "Recebido", cancelled: "Cancelado" }

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  if (!canReadSuppliers(role)) notFound()
  const page = pageNumber(params.page)
  const status = typeof params.status === "string" && Object.hasOwn(statuses, params.status) ? params.status : ""
  const supplier = z.guid().safeParse(params.fornecedor).data ?? ""
  const q = typeof params.q === "string" && /^#?\d{1,12}$/.test(params.q) ? params.q.replace("#", "") : ""
  let query = supabase.from("purchase_orders").select(purchaseColumns, { count: "exact" }).eq("organization_id", organization.id)
  if (status) query = query.eq("status", status)
  if (supplier) query = query.eq("supplier_id", supplier)
  if (q) query = query.eq("number", Number(q))
  const list = await query.order("number", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1).returns<Purchase[]>()
  return <>
    <PageHeading title="Compras" description="Crie pedidos e acompanhe o recebimento de mercadorias."
      actions={canManageSuppliers(role) && <Link href="/compras/novo" className="button button-primary"><Plus size={16} />Nova compra</Link>} />
    <Section title="Pedidos de compra"
      actions={supplier && <Link className="button" href="/compras">Todos os fornecedores</Link>}>
      <SearchBar action="/compras" defaultValue={q} placeholder="Número do pedido">
        {supplier && <input name="fornecedor" type="hidden" value={supplier} />}
        <select name="status" aria-label="Status da compra" defaultValue={status}>
          <option value="">Todos os status</option>
          {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </SearchBar>
      {list.error ? <QueryError /> : !list.data.length ? <Empty title="Nenhum pedido de compra encontrado" /> :
        <Table labels={["Pedido", "Fornecedor", "Previsão de entrega", "Vencimento", "Total", "Status"]}>
          {list.data.map(purchase => <tr key={purchase.id}>
            <td><Link className={styles.link} href={`/compras/${purchase.id}`}>#{purchase.number}</Link></td>
            <td><Link className={styles.link} href={`/fornecedores/${purchase.supplier_id}`}>{purchase.suppliers?.name ?? "Fornecedor"}</Link></td>
            <td>{dateLabel(purchase.expected_on)}</td><td>{dateLabel(purchase.due_on)}</td><td><strong>{money(purchase.total_cents)}</strong></td>
            <td><Status value={purchase.status} /></td>
          </tr>)}
        </Table>}
      {!list.error && <Pagination path="/compras" page={page} total={list.count ?? 0} query={{ q, status, fornecedor: supplier }} />}
    </Section>
  </>
}
