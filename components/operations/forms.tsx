import { FieldGrid, InputField, SelectField, TextField } from "@/components/commerce/fields"
import { ActionForm } from "@/components/commerce/form"
import { today } from "@/lib/commerce/format"
import { savePayable, saveSupplier } from "@/lib/operations/actions"
import { expenseCategories, type Payable, type Supplier } from "@/lib/operations/types"
import { SupplierPicker } from "./pickers"

export function SupplierForm({ workspaceId, supplier }: { workspaceId: string; supplier?: Supplier }) {
  return <ActionForm action={saveSupplier} submitLabel="Salvar fornecedor" workspaceId={workspaceId}>
    {supplier && <input type="hidden" name="id" value={supplier.id} />}
    <FieldGrid>
      <InputField label="Nome do fornecedor" name="name" defaultValue={supplier?.name} maxLength={160} required />
      <InputField label="CPF ou CNPJ" name="document" defaultValue={supplier?.document ?? ""} maxLength={24} inputMode="numeric" />
      <InputField label="Contato comercial" name="contact_name" defaultValue={supplier?.contact_name ?? ""} maxLength={100} />
      <InputField label="E-mail" type="email" name="email" defaultValue={supplier?.email ?? ""} maxLength={254} />
      <InputField label="Telefone" type="tel" name="phone" defaultValue={supplier?.phone ?? ""} maxLength={32} />
      {supplier ? <SelectField label="Status do fornecedor" name="status" defaultValue={supplier.status}>
        <option value="active">Ativo</option><option value="inactive">Inativo</option>
      </SelectField> : <input type="hidden" name="status" value="active" />}
      <TextField label="Observações" name="notes" defaultValue={supplier?.notes ?? ""} maxLength={1500} rows={3} />
    </FieldGrid>
  </ActionForm>
}

export function PayableForm({ workspaceId, request, payable }: { workspaceId: string; request: string; payable?: Payable }) {
  const initial = payable?.supplier_id && payable.suppliers ? { id: payable.supplier_id, label: payable.suppliers.name } : undefined
  return <ActionForm action={savePayable} submitLabel="Salvar despesa" workspaceId={workspaceId}>
    {payable && <input type="hidden" name="id" value={payable.id} />}
    <input type="hidden" name="request" value={request} />
    <FieldGrid>
      <InputField wide label="Descrição da despesa" name="description" defaultValue={payable?.description} maxLength={200} required />
      <SelectField label="Categoria" name="category" defaultValue={payable?.category ?? "operational"}>
        {Object.entries(expenseCategories).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </SelectField>
      <InputField label="Valor (R$)" name="amount" defaultValue={payable ? (payable.amount_cents / 100).toFixed(2).replace(".", ",") : ""} inputMode="decimal" maxLength={16} required />
      <InputField label="Vencimento" name="due_on" type="date" defaultValue={payable?.due_on ?? today()} required />
      <SupplierPicker initial={initial} />
    </FieldGrid>
  </ActionForm>
}
