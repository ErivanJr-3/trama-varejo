import { randomUUID } from "node:crypto"
import { notFound } from "next/navigation"
import { PageHeading, Section } from "@/components/commerce/ui"
import { PayableForm } from "@/components/operations/forms"
import { canManagePayables } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

export default async function NewPayablePage() {
  const { role, organization } = await getWorkspace()
  if (!canManagePayables(role)) notFound()
  return <>
    <PageHeading title="Nova despesa" back={{ href: "/despesas", label: "Contas a pagar" }} />
    <Section title="Dados da despesa"><PayableForm workspaceId={organization.id} request={randomUUID()} /></Section>
  </>
}
