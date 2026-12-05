import type { Metadata } from "next"
import Link from "next/link"
import { Plus } from "lucide-react"
import { notFound } from "next/navigation"
import { Empty, PageHeading, Pagination, QueryError, SearchBar, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"
import { pageNumber, PAGE_SIZE, queryText } from "@/lib/commerce/format"
import { canManageSuppliers, canReadSuppliers, supplierColumns, type Supplier } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

export const metadata: Metadata = { title: "Fornecedores" }

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ supabase, organization, role }, params] = await Promise.all([getWorkspace(), searchParams])
  if (!canReadSuppliers(role)) notFound()
  const page = pageNumber(params.page)
  const q = queryText(params.q)
  const status = params.status === "active" || params.status === "inactive" ? params.status : ""
  let query = supabase.from("suppliers").select(supplierColumns, { count: "exact" }).eq("organization_id", organization.id)
  if (status) query = query.eq("status", status)
  if (q) {
    const document = q.replace(/\D/g, "")
    query = document ? query.or(`name.ilike.%${q}%,document.eq.${document}`) : query.ilike("name", `%${q}%`)
  }
  const list = await query.order("name").order("id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1).returns<Supplier[]>()
  return <>
    <PageHeading title="Fornecedores" description="Consulte os contatos e dados comerciais de quem fornece mercadorias à sua loja."
      actions={canManageSuppliers(role) && <Link href="/fornecedores/novo" className="button button-primary"><Plus size={16} />Novo fornecedor</Link>} />
    <Section title="Cadastro de fornecedores">
      <SearchBar action="/fornecedores" defaultValue={q} placeholder="Nome ou CPF/CNPJ">
        <select name="status" aria-label="Status do fornecedor" defaultValue={status}>
          <option value="">Todos os status</option><option value="active">Ativo</option><option value="inactive">Inativo</option>
        </select>
      </SearchBar>
      {list.error ? <QueryError /> : !list.data.length ? <Empty title="Nenhum fornecedor encontrado" /> :
        <Table labels={["Fornecedor", "Contato comercial", "E-mail", "Telefone", "Status"]}>
          {list.data.map(supplier => <tr key={supplier.id}>
            <td><Link className={styles.link} href={`/fornecedores/${supplier.id}`}>{supplier.name}</Link></td>
            <td>{supplier.contact_name || "—"}</td><td>{supplier.email || "—"}</td><td>{supplier.phone || "—"}</td>
            <td><Status value={supplier.status} /></td>
          </tr>)}
        </Table>}
      {!list.error && <Pagination path="/fornecedores" page={page} total={list.count ?? 0} query={{ q, status }} />}
    </Section>
  </>
}
