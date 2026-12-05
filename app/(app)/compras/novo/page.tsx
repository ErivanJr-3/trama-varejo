import { randomUUID } from "node:crypto"
import Link from "next/link"
import { notFound } from "next/navigation"
import { PageHeading, Section } from "@/components/commerce/ui"
import { PurchaseForm } from "@/components/operations/purchase-form"
import { today } from "@/lib/commerce/format"
import { canManageSuppliers } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

export default async function NewPurchasePage() {
  const { organization, role } = await getWorkspace()
  if (!canManageSuppliers(role)) notFound()
  return <>
    <PageHeading title="Nova compra" back={{ href: "/compras", label: "Compras" }}
      actions={<Link href="/fornecedores/novo" className="button">Cadastrar fornecedor</Link>} />
    <Section title="Pedido de compra">
      <PurchaseForm workspaceId={organization.id} request={randomUUID()} currentDate={today()} />
    </Section>
  </>
}
