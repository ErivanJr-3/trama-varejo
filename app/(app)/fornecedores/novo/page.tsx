import { notFound } from "next/navigation"
import { PageHeading, Section } from "@/components/commerce/ui"
import { SupplierForm } from "@/components/operations/forms"
import { canManageSuppliers } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

export default async function NewSupplierPage() {
  const { organization, role } = await getWorkspace()
  if (!canManageSuppliers(role)) notFound()
  return <>
    <PageHeading title="Novo fornecedor" back={{ href: "/fornecedores", label: "Fornecedores" }} />
    <Section title="Dados comerciais"><SupplierForm workspaceId={organization.id} /></Section>
  </>
}
