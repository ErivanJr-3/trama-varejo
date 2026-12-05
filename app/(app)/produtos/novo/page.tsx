import { notFound } from "next/navigation"
import { getWorkspace } from "@/lib/workspace"
import { canManageInventory } from "@/lib/commerce/roles"
import { createProduct } from "@/lib/commerce/actions"
import { ActionForm } from "@/components/commerce/form"
import { ProductFields, VariantFields } from "@/components/commerce/product-fields"
import { PageHeading, Section } from "@/components/commerce/ui"

export default async function CreateProductPage() {
  const { role, organization } = await getWorkspace()
  if (!canManageInventory(role)) notFound()
  return <>
    <PageHeading title="Novo produto" description="Cadastre a peça e sua primeira combinação de cor e tamanho." back={{ href: "/produtos", label: "Produtos" }} />
    <Section title="Informações do produto">
      <ActionForm action={createProduct} workspaceId={organization.id} submitLabel="Cadastrar produto">
        <ProductFields />
        <Section title="Primeira variação" description="Cada combinação deve ter seu próprio SKU e quantidade em estoque.">
          <div style={{ padding: 20 }}><VariantFields /></div>
        </Section>
      </ActionForm>
    </Section>
  </>
}
