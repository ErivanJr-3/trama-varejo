import Link from "next/link"
import { Download, Plus } from "lucide-react"
import { notFound } from "next/navigation"
import { getWorkspace } from "@/lib/workspace"
import { dateLabel, money, PAGE_SIZE, pageNumber, paymentLabel, paymentMethods } from "@/lib/commerce/format"
import { canCreateSale, canManageFinance, canReadSales } from "@/lib/commerce/roles"
import { parseSalesFilters, salesQuery } from "@/lib/commerce/sales"
import { Empty, PageHeading, Pagination, QueryError, SearchBar, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"

export default async function SalesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  if (!canReadSales(role)) notFound()
  const filters = parseSalesFilters(params)
  const page = pageNumber(params.page)
  const { number, ...otherFilters } = filters
  const urlFilters = { q: number, ...otherFilters }
  const { data, error, count } = await salesQuery(supabase, organization.id, filters).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
  const add = canCreateSale(role) && <Link className="button button-primary" href="/pdv"><Plus size={17} /> Nova venda</Link>
  return <>
    <PageHeading title="Vendas" description="Consulte vendas, formas de pagamento e comprovantes comerciais." actions={add} />
    <Section title="Histórico de vendas" description={count === null ? undefined : `${count} ${count === 1 ? "venda encontrada" : "vendas encontradas"}`}
      actions={canManageFinance(role) && <a className="button" href={"/api/relatorios/vendas?" + new URLSearchParams(urlFilters)}><Download size={15} /> CSV</a>}>
      <SearchBar action="/vendas" defaultValue={number} placeholder="Número da venda">
        <input type="date" name="from" aria-label="Data inicial" defaultValue={filters.from} />
        <input type="date" name="to" aria-label="Data final" defaultValue={filters.to} />
        <select name="method" aria-label="Forma de pagamento" defaultValue={filters.method}>
          <option value="">Todas as formas</option>
          {Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select name="status" aria-label="Status da venda" defaultValue={filters.status}>
          <option value="">Todos os status</option><option value="completed">Concluídas</option><option value="cancelled">Canceladas</option>
        </select>
      </SearchBar>
      {error ? <QueryError /> : data.length === 0 ? <Empty title="Nenhuma venda encontrada" action={!Object.values(filters).some(Boolean) && add} /> :
        <Table labels={["Venda", "Cliente", "Data", "Pagamento", "Total", "Status"]}>
          {data.map(row => <tr key={row.id}>
            <td><Link className={styles.link} href={`/vendas/${row.id}`}>#{row.number}</Link></td>
            <td>{row.customers?.name ?? "Consumidor final"}</td><td>{dateLabel(row.created_at)}</td>
            <td>{paymentLabel(row.payment_method)}</td><td><strong>{money(row.total_cents)}</strong></td><td><Status value={row.status} /></td>
          </tr>)}
        </Table>}
      {!error && <Pagination path="/vendas" page={page} total={count ?? 0} query={urlFilters} />}
    </Section>
  </>
}
