import { randomUUID } from "node:crypto"
import Link from "next/link"
import { notFound } from "next/navigation"
import { z } from "zod"
import { ActionForm } from "@/components/commerce/form"
import { FieldGrid, InputField } from "@/components/commerce/fields"
import { PageHeading, QueryError, Section, Status } from "@/components/commerce/ui"
import { PayableForm } from "@/components/operations/forms"
import styles from "@/components/operations/operations.module.css"
import { dateLabel, money, today } from "@/lib/commerce/format"
import { closePayable } from "@/lib/operations/actions"
import { canManagePayables, canReadPayables, expenseCategories, payableColumns, type Payable } from "@/lib/operations/types"
import { getWorkspace } from "@/lib/workspace"

export default async function PayablePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ supabase, organization, role }, { id }] = await Promise.all([getWorkspace(), params])
  if (!canReadPayables(role) || !z.guid().safeParse(id).success) notFound()
  const result = await supabase.from("payables").select(payableColumns).eq("organization_id", organization.id)
    .eq("id", id).returns<Payable[]>().maybeSingle()
  if (result.error) return <QueryError />
  if (!result.data) notFound()
  const expense = result.data
  const currentDate = today()
  const canClose = canManagePayables(role) && expense.status === "pending"
  return <div className="grid gap-4">
    <PageHeading title={expense.description} back={{ href: "/despesas", label: "Contas a pagar" }}
      actions={expense.status === "paid" ? <Status value="received" label="Paga" /> :
        expense.status === "cancelled" ? <Status value="cancelled" label="Cancelada" /> :
        expense.due_on < currentDate ? <Status value="overdue" label="Vencida" /> : <Status value="pending" label="A vencer" />} />
    <Section title="Dados da despesa"
      actions={expense.purchase_order_id ? <Link className="button" href={`/compras/${expense.purchase_order_id}`}>Ver pedido de compra</Link> : undefined}>
      {canClose && !expense.purchase_order_id
        ? <PayableForm workspaceId={organization.id} request={randomUUID()} payable={expense} />
        : <dl className={styles.details}>
          <div><dt>Valor</dt><dd>{money(expense.amount_cents)}</dd></div>
          <div><dt>Categoria</dt><dd>{expenseCategories[expense.category]}</dd></div>
          <div><dt>Vencimento</dt><dd>{dateLabel(expense.due_on)}</dd></div>
          <div><dt>Fornecedor</dt><dd>{expense.suppliers?.name ?? "—"}</dd></div>
          {expense.paid_on && <div><dt>Pagamento em</dt><dd>{dateLabel(expense.paid_on)}</dd></div>}
          {expense.payment_reference && <div><dt>Referência</dt><dd>{expense.payment_reference}</dd></div>}
        </dl>}
    </Section>
    {canClose && <Section title="Registrar pagamento" description="Use esta ação para registrar um pagamento já concluído.">
      <ActionForm workspaceId={organization.id} action={closePayable} submitLabel="Registrar pagamento" confirm={`Registrar o pagamento de ${money(expense.amount_cents)} no controle interno?`}>
        <input type="hidden" name="id" value={id} /><input type="hidden" name="cancel" value="0" />
        <FieldGrid>
          <InputField label="Data do pagamento" name="paid_on" type="date" defaultValue={currentDate} max={currentDate} required />
          <InputField label="Referência do pagamento" name="reference" maxLength={100} />
        </FieldGrid>
      </ActionForm>
    </Section>}
    {canClose && !expense.purchase_order_id &&
      <Section title="Cancelar despesa">
        <ActionForm workspaceId={organization.id} action={closePayable} submitLabel="Cancelar despesa" danger confirm="Cancelar esta despesa pendente?">
          <input type="hidden" name="id" value={id} /><input type="hidden" name="cancel" value="1" />
        </ActionForm>
      </Section>}
  </div>
}
