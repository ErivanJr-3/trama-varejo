import Link from "next/link"
import { ArrowUpRight, Plus } from "lucide-react"
import { notFound } from "next/navigation"
import { getWorkspace } from "@/lib/workspace"
import { dateLabel, PAGE_SIZE, pageNumber, queryText } from "@/lib/commerce/format"
import { canManageCustomers, canReadSales } from "@/lib/commerce/roles"
import { Empty, PageHeading, Pagination, QueryError, SearchBar, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"

type CustomerRow = { id: string; name: string; email: string | null; phone: string | null; whatsapp: string | null; status: string; created_at: string }

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  if (!canReadSales(role)) notFound()
  const q = queryText(params.q)
  const status = params.status === "active" || params.status === "inactive" ? params.status : ""
  const page = pageNumber(params.page)
  let query = supabase.from("customers").select("id,name,email,phone,whatsapp,status,created_at", { count: "exact" }).eq("organization_id", organization.id)
  if (q) {
    const digits = q.replace(/\D/g, "")
    query = query.or([`name.ilike.%${q}%`, `email.ilike.%${q}%`,
      ...(digits ? [`document.ilike.%${digits}%`, `phone.ilike.%${digits}%`, `whatsapp.ilike.%${digits}%`] : []),
    ].join(","))
  }
  if (status) query = query.eq("status", status)
  const { data, count, error } = await query.order("name").order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1).returns<CustomerRow[]>()
  const add = canManageCustomers(role) && <Link className="button button-primary" href="/clientes/novo"><Plus size={17} /> Novo cliente</Link>
  return <>
    <PageHeading title="Clientes" description="Gerencie contatos e acompanhe o histórico de compras." actions={add} />
    <Section title="Carteira de clientes" description={count === null ? undefined : `${count} ${count === 1 ? "cliente encontrado" : "clientes encontrados"}`}>
      <SearchBar action="/clientes" defaultValue={q} placeholder="Nome, documento ou telefone">
        <select aria-label="Status do cliente" name="status" defaultValue={status}>
          <option value="">Todos os status</option><option value="active">Ativos</option><option value="inactive">Inativos</option>
        </select>
      </SearchBar>
      {error ? <QueryError /> : data.length === 0 ? <Empty title={q || status ? "Nenhum cliente encontrado" : "Sua carteira está vazia"} action={!(q || status) && add}>
        {q || status ? "Ajuste a busca ou o status selecionado." : "Cadastre um cliente para registrar suas compras e cobranças."}
      </Empty> : <Table labels={["Cliente", "Contato", "Cadastro", "Status", <span key="action" className="sr-only">Ação</span>]}>
        {data.map(row => <tr key={row.id}>
          <td><Link className={styles.link} href={`/clientes/${row.id}`}>{row.name}</Link><span className={styles.secondary}>{row.email ?? "E-mail não cadastrado"}</span></td>
          <td>{row.whatsapp ?? row.phone ?? "—"}</td><td>{dateLabel(row.created_at)}</td><td><Status value={row.status} /></td>
          <td><Link href={`/clientes/${row.id}`} aria-label={`Abrir cadastro de ${row.name}`}><ArrowUpRight size={16} /></Link></td>
        </tr>)}
      </Table>}
      {!error && <Pagination path="/clientes" page={page} total={count ?? 0} query={{ q, status }} />}
    </Section>
  </>
}
