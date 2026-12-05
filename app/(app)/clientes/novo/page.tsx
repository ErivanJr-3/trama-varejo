import { notFound } from "next/navigation"
import { getWorkspace } from "@/lib/workspace"
import { canManageCustomers } from "@/lib/commerce/roles"
import { CustomerForm } from "@/components/commerce/customer-form"
import { PageHeading, Section } from "@/components/commerce/ui"

export default async function NewCustomerPage() {
  const { role, organization } = await getWorkspace()
  if (!canManageCustomers(role)) notFound()
  return <>
    <PageHeading title="Novo cliente" description="Cadastre os dados que sua loja precisa para vender e cobrar." back={{ href: "/clientes", label: "Clientes" }} />
    <Section title="Dados do cliente"><CustomerForm workspaceId={organization.id} /></Section>
  </>
}
