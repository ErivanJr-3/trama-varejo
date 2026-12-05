import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { can, getWorkspace } from "@/lib/workspace"
import { addVariant, updateProduct, updateVariant } from "@/lib/commerce/actions"
import { money } from "@/lib/commerce/format"
import { canManageInventory } from "@/lib/commerce/roles"
import { ActionForm } from "@/components/commerce/form"
import { ProductFields, VariantFields } from "@/components/commerce/product-fields"
import { Empty, PageHeading, QueryError, Section, Status, Table } from "@/components/commerce/ui"
import styles from "@/components/commerce/commerce.module.css"

type Product = { id: string; name: string; category: string | null; brand: string | null; description: string | null; status: string }
type Variant = { id: string; sku: string; barcode: string | null; color: string | null; size: string | null; cost_cents: number; price_cents: number; stock: number; minimum_stock: number }

export default async function ProductPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ editar?: string }>
}) {
  const [{ supabase, organization, role }, { id }, { editar }] = await Promise.all([getWorkspace(), params, searchParams])
  if (!can(role, "products") || !z.guid().safeParse(id).success) notFound()
  const mayEdit = canManageInventory(role)
  const [product, variants] = await Promise.all([
    supabase.from("products").select("id,name,category,brand,description,status").eq("organization_id", organization.id)
      .eq("id", id).returns<Product[]>().maybeSingle(),
    supabase.from("product_variants").select("id,sku,barcode,color,size,cost_cents,price_cents,stock,minimum_stock")
      .eq("organization_id", organization.id).eq("product_id", id).order("sku").returns<Variant[]>(),
  ])
  if (product.error) return <QueryError />
  if (!product.data) notFound()
  const item = product.data
  const editing = mayEdit ? variants.data?.find(variant => variant.id === editar) : undefined
  return <>
    <PageHeading title={item.name} description={[item.category, item.brand].filter(Boolean).join(" · ") || undefined}
      actions={<Status value={item.status} />} back={{ href: "/produtos", label: "Produtos" }} />
    <div className={styles.twoColumns}>
      <div className={styles.groups}>
        <Section title="Variações" description="Preços e saldos por cor e tamanho.">
          {variants.error ? <QueryError /> : variants.data.length === 0 ? <Empty title="Nenhuma variação cadastrada" /> :
            <Table labels={["SKU", "Cor", "Tamanho", ...(mayEdit ? ["Custo"] : []), "Preço", "Estoque", ...(mayEdit ? ["Ações"] : [])]}>
              {variants.data.map(row => <tr key={row.id}>
                <td><strong>{row.sku}</strong>{row.barcode && <span className={styles.secondary}>{row.barcode}</span>}</td>
                <td>{row.color ?? "—"}</td><td>{row.size ?? "—"}</td>
                {mayEdit && <td>{money(row.cost_cents)}</td>}<td>{money(row.price_cents)}</td>
                <td>{mayEdit ? <Link className={styles.link} href={`/estoque?variant=${row.id}`}>{row.stock} un.</Link> : row.stock + " un."}
                  {row.stock <= row.minimum_stock && <span className={styles.secondary}>Reposição indicada</span>}</td>
                {mayEdit && <td><Link className={styles.link} href={`/produtos/${id}?editar=${row.id}#editar-variacao`} aria-label={`Editar variação ${row.sku}`}>Editar</Link></td>}
              </tr>)}
            </Table>}
        </Section>
        {editing && <div id="editar-variacao"><Section title={`Editar ${editing.sku}`} actions={<Link href={`/produtos/${id}`} className="button">Fechar edição</Link>}>
          <ActionForm key={editing.id} action={updateVariant} workspaceId={organization.id} submitLabel="Salvar variação">
            <input type="hidden" name="product_id" value={item.id} />
            <input type="hidden" name="id" value={editing.id} />
            <VariantFields variant={editing} />
          </ActionForm>
        </Section></div>}
        {mayEdit && <Section title="Adicionar variação">
          <ActionForm action={addVariant} workspaceId={organization.id} submitLabel="Cadastrar variação">
            <input type="hidden" name="product_id" value={item.id} />
            <VariantFields />
          </ActionForm>
        </Section>}
      </div>
      <Section title="Dados do produto">
        {mayEdit ? <ActionForm action={updateProduct} workspaceId={organization.id} submitLabel="Salvar alterações"><ProductFields product={item} /></ActionForm> :
          <dl className={styles.details}>
            <div><dt>Categoria</dt><dd>{item.category ?? "—"}</dd></div>
            <div><dt>Marca</dt><dd>{item.brand ?? "—"}</dd></div>
            <div className={styles.wide}><dt>Descrição</dt><dd>{item.description ?? "—"}</dd></div>
          </dl>}
      </Section>
    </div>
  </>
}
