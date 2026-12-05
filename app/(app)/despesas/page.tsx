import type { Metadata } from "next"
import Link from "next/link"
import { Plus } from "lucide-react"
import { notFound } from "next/navigation"
import { z } from "zod"
import { Empty, PageHeading, Pagination, QueryError, SearchBar, Section, Status, Table } from "@/components/commerce/ui"
import tableStyles from "@/components/commerce/commerce.module.css"
import styles from "@/components/operations/operations.module.css"
import { dateLabel, money, pageNumber, PAGE_SIZE, queryText, today } from "@/lib/commerce/format"
import { canManagePayables, canReadPayables, expenseCategories, payableColumns, type Payable } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

export const metadata: Metadata = { title: "Contas a pagar" }

type CashFlow = { received_cents: number; paid_cents: number; expected_cents: number; due_cents: number }
const statuses = { pending: "A vencer", overdue: "Vencidas", paid: "Pagas", cancelled: "Canceladas" }

export default async function PayablesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  if (!canReadPayables(role)) notFound()
  const currentDate = today()
  const month = typeof params.mes === "string" && /^\d{4}-\d{2}$/.test(params.mes) && z.iso.date().safeParse(params.mes + "-01").success
    ? params.mes : currentDate.slice(0, 7)
  const page = pageNumber(params.page)
  const q = queryText(params.q)
  const status = typeof params.status === "string" && Object.hasOwn(statuses, params.status) ? params.status : ""
  const category = typeof params.categoria === "string" && Object.hasOwn(expenseCategories, params.categoria) ? params.categoria : ""
  let query = supabase.from("payables").select(payableColumns, { count: "exact" }).eq("organization_id", organization.id)
  if (q) query = query.ilike("description", `%${q}%`)
  if (category) query = query.eq("category", category)
  if (status === "pending") query = query.eq("status", "pending").gte("due_on", currentDate)
  else if (status === "overdue") query = query.eq("status", "pending").lt("due_on", currentDate)
  else if (status) query = query.eq("status", status)
  const [list, flow] = await Promise.all([
    query.order("due_on").order("id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1).returns<Payable[]>(),
    supabase.rpc("cash_flow_month", { p_organization_id: organization.id, p_month: month + "-01" }).returns<CashFlow[]>().maybeSingle(),
  ])
  const totals = flow.data
  const realized = totals ? totals.received_cents - totals.paid_cents : 0
  const values: [string, number][] = totals ? [
    ["Entradas disponíveis", totals.received_cents], ["Despesas pagas", totals.paid_cents], ["Movimento realizado", realized],
    ["Entradas previstas", totals.expected_cents], ["Despesas em aberto", totals.due_cents],
    ["Movimento projetado", realized + totals.expected_cents - totals.due_cents],
  ] : []

  return <div className="grid gap-4">
    <PageHeading title="Contas a pagar" description="Organize seus vencimentos e acompanhe entradas e despesas da loja."
      actions={canManagePayables(role) && <Link href="/despesas/nova" className="button button-primary"><Plus size={16} />Nova despesa</Link>} />
    <Section title="Fluxo de caixa" description="Movimentação do mês selecionado, sem saldo inicial."
      actions={<form className={styles.month} method="get" action="/despesas">
        {q && <input name="q" type="hidden" value={q} />}
        {status && <input name="status" type="hidden" value={status} />}
        {category && <input name="categoria" type="hidden" value={category} />}
        <label className="field"><span>Mês</span><input name="mes" type="month" defaultValue={month} required /></label>
        <button type="submit" className="button">Aplicar</button>
      </form>}>
      {flow.error || !totals ? <QueryError /> :
        <div className={styles.cashGrid}>{values.map(([label, cents]) => <div key={label}><span>{label}</span><strong>{money(cents)}</strong></div>)}</div>}
    </Section>
    <Section title="Despesas">
      <SearchBar action="/despesas" defaultValue={q} placeholder="Descrição da despesa">
        <input type="hidden" name="mes" value={month} />
        <select aria-label="Categoria da despesa" name="categoria" defaultValue={category}>
          <option value="">Todas as categorias</option>
          {Object.entries(expenseCategories).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
        <select aria-label="Status da despesa" name="status" defaultValue={status}>
          <option value="">Todos os status</option>
          {Object.entries(statuses).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </SearchBar>
      {list.error ? <QueryError /> : !list.data.length ? <Empty title="Nenhuma despesa encontrada" /> :
        <Table labels={["Despesa", "Categoria", "Fornecedor", "Vencimento", "Valor", "Status"]}>
          {list.data.map(expense => <tr key={expense.id}>
            <td><Link className={tableStyles.link} href={`/despesas/${expense.id}`}>{expense.description}</Link></td>
            <td>{expenseCategories[expense.category]}</td><td>{expense.suppliers?.name ?? "—"}</td><td>{dateLabel(expense.due_on)}</td>
            <td><strong>{money(expense.amount_cents)}</strong></td>
            <td><PayableStatus expense={expense} currentDate={currentDate} /></td>
          </tr>)}
        </Table>}
      {!list.error && <Pagination path="/despesas" page={page} total={list.count ?? 0} query={{ q, status, categoria: category, mes: month }} />}
    </Section>
  </div>
}

function PayableStatus({ expense, currentDate }: { expense: Payable; currentDate: string }) {
  if (expense.status === "paid") return <Status value="received" label="Paga" />
  if (expense.status === "cancelled") return <Status value="cancelled" label="Cancelada" />
  return expense.due_on < currentDate ? <Status value="overdue" label="Vencida" /> : <Status value="pending" label="A vencer" />
}
