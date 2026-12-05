import Link from "next/link"
import { FileText } from "lucide-react"
import { notFound } from "next/navigation"
import { z } from "zod"
import { can, getWorkspace } from "@/lib/workspace"
import { settleReceivable } from "@/lib/commerce/actions"
import { dateLabel, money, PAGE_SIZE, pageNumber, paymentLabel, paymentMethods, paymentStatus, today } from "@/lib/commerce/format"
import { canManageFinance } from "@/lib/commerce/roles"
import { ActionForm } from "@/components/commerce/form"
import { Empty, PageHeading, Pagination, QueryError, SearchBar, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"

type Receivable = {
  id: string; sale_id: string; installment_number: number; amount_cents: number; status: string; due_date: string
  paid_at: string | null; payment_method: string; customers: { name: string } | null; sales: { number: number } | null
}
const statuses = {
  pending: "A vencer",
  overdue: "Vencidas",
  confirmed: "Confirmadas",
  received: "Recebidas",
  cancelled: "Canceladas",
  refunded: "Estornadas",
}
type FinanceStatus = keyof typeof statuses

export default async function FinancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  if (!canManageFinance(role)) notFound()
  const mayManageBoleto = can(role, "finance:manage")
  const page = pageNumber(params.page)
  const status = typeof params.status === "string" && Object.hasOwn(statuses, params.status) ? params.status as FinanceStatus : ""
  const method = typeof params.method === "string" && Object.hasOwn(paymentMethods, params.method) ? params.method : ""
  const q = typeof params.q === "string" && /^#?\d{1,10}$/.test(params.q) ? params.q.replace("#", "") : ""
  const date = today()
  const iso = z.iso.date()
  const from = iso.safeParse(params.from).data ?? ""
  const to = iso.safeParse(params.to).data ?? ""
  let query = supabase.from("receivables").select(`id,sale_id,installment_number,amount_cents,status,due_date,paid_at,payment_method,customers(name),${q ? "sales!inner(number)" : "sales(number)"}`, { count: "exact" }).eq("organization_id", organization.id)
  if (status === "pending") query = query.eq("status", "pending").gte("due_date", date)
  else if (status === "overdue") query = query.eq("status", "pending").lt("due_date", date)
  else if (status) query = query.eq("status", status)
  if (method) query = query.eq("payment_method", method)
  if (from) query = query.gte("due_date", from)
  if (to) query = query.lte("due_date", to)
  if (q) query = query.eq("sales.number", Number(q))

  const [list, totals] = await Promise.all([
    query.order("due_date").order("id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1).returns<Receivable[]>(),
    supabase.rpc("finance_totals", { p_organization_id: organization.id }).maybeSingle(),
  ])
  const amounts = totals.data as Record<"pending_cents" | "overdue_cents" | "confirmed_cents" | "received_cents", number> | null
  const metricStates = ["pending", "overdue", "confirmed", "received"] as const
  const nextParams = { status, method, q, from, to }
  return <>
    <PageHeading title="Financeiro" description="Acompanhe contas a receber, boletos e vencimentos da sua loja."
      actions={mayManageBoleto && <Link href="/integracoes#boletos" className="button"><FileText size={16} /> Boletos</Link>} />
    <div className={styles.metrics}>
      {metricStates.map(state =>
        <Link key={state} href={`/financeiro?status=${state}`} className={styles.metric} aria-current={status === state ? "page" : undefined}>
          <span>{statuses[state]}</span><strong>{amounts ? money(amounts[`${state}_cents`]) : "—"}</strong>
        </Link>)}
    </div>
    <Section title="Contas a receber" description="Cada linha representa uma parcela registrada.">
      <SearchBar action="/financeiro" defaultValue={q} placeholder="Número da venda">
        <select aria-label="Status da parcela" name="status" defaultValue={status}>
          <option value="">Todos os status</option>{Object.entries(statuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
        <select aria-label="Forma de pagamento" name="method" defaultValue={method}>
          <option value="">Todas as formas</option>
          {Object.entries(paymentMethods).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
        <input type="date" name="from" aria-label="Vencimentos a partir de" defaultValue={from} />
        <input type="date" name="to" aria-label="Vencimentos até" defaultValue={to} />
      </SearchBar>
      {list.error ? <QueryError /> : list.data.length === 0 ? <Empty title="Nenhuma parcela encontrada">
        {Object.values(nextParams).some(Boolean) ? "Ajuste os filtros para ver outros lançamentos." : "As parcelas aparecerão após o registro de vendas."}
      </Empty> : <Table labels={["Cliente", "Venda", "Vencimento", "Forma", "Valor", "Status", "Ações"]}>
        {list.data.map(row => <tr key={row.id}>
          <td><strong>{row.customers?.name ?? "Consumidor final"}</strong><span className={styles.secondary}>Parcela {row.installment_number}</span></td>
          <td><Link className={styles.link} href={`/vendas/${row.sale_id}`}>{row.sales ? "#" + row.sales.number : "Abrir venda"}</Link></td>
          <td>{dateLabel(row.due_date)}</td><td>{paymentLabel(row.payment_method)}</td><td><strong>{money(row.amount_cents)}</strong></td>
          <td><Status value={paymentStatus(row.status, row.due_date)} /></td>
          <td>{mayManageBoleto && row.payment_method === "boleto" && row.status === "pending"
            ? <Link className="button" href={`/integracoes?receivable=${row.id}#boletos`}>Gerenciar boleto</Link>
            : row.payment_method !== "boleto" && ["pending", "confirmed"].includes(row.status)
              ? <ActionForm action={settleReceivable} workspaceId={organization.id} submitLabel="Registrar recebimento" compact
                confirm={`Registrar recebimento de ${money(row.amount_cents)}? Escolha esta ação somente após conferir a entrada do valor.`}>
                <input type="hidden" name="id" value={row.id} />
              </ActionForm>
              : dateLabel(row.paid_at)}</td>
        </tr>)}
      </Table>}
      {!list.error && <Pagination path="/financeiro" page={page} total={list.count ?? 0} query={nextParams} />}
    </Section>
  </>
}
