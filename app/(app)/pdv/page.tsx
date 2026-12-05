import { randomUUID } from "node:crypto"
import { notFound } from "next/navigation"
import { getWorkspace } from "@/lib/workspace"
import { activeCustomers, availableVariants } from "@/lib/commerce/checkout-queries"
import { today } from "@/lib/commerce/format"
import { canCancelSale, canCreateSale } from "@/lib/commerce/roles"
import { CheckoutForm } from "@/components/commerce/checkout-form"
import { PageHeading, QueryError } from "@/components/commerce/ui"

export default async function CheckoutPage() {
  const { supabase, organization, role } = await getWorkspace()
  if (!canCreateSale(role)) notFound()
  const [products, customers] = await Promise.all([
    availableVariants(supabase, organization.id, ""),
    activeCustomers(supabase, organization.id, ""),
  ])
  return <>
    <PageHeading title="Ponto de venda" description="Selecione os produtos, escolha o pagamento e confirme a venda." back={{ href: "/vendas", label: "Vendas" }} />
    {products.error || customers.error ? <QueryError /> : <CheckoutForm
      initialProducts={products.data ?? []} initialCustomers={customers.data ?? []} requestId={randomUUID()} workspaceId={organization.id}
      initialDate={today()} allowDiscount={canCancelSale(role)} />}
  </>
}
