import { saveCustomer } from "@/lib/commerce/actions"
import { ActionForm } from "./form"
import { CheckboxField, FieldGrid, InputField, SelectField, TextField } from "./fields"

export type Customer = {
  id: string
  name: string
  email: string | null
  document: string | null
  phone: string | null
  whatsapp: string | null
  notes: string | null
  status: string
  contact_consent: boolean
}

export function CustomerForm({ customer, workspaceId }: { customer?: Customer; workspaceId: string }) {
  return <ActionForm action={saveCustomer} workspaceId={workspaceId} submitLabel={customer ? "Salvar alterações" : "Cadastrar cliente"}>
    {customer && <input type="hidden" name="id" value={customer.id} />}
    <FieldGrid>
      <InputField label="Nome completo" name="name" defaultValue={customer?.name} required minLength={2} maxLength={160} wide autoComplete="name" />
      <InputField label="CPF ou CNPJ" name="document" defaultValue={customer?.document ?? ""} inputMode="numeric" maxLength={24} />
      <InputField label="E-mail" name="email" type="email" defaultValue={customer?.email ?? ""} maxLength={254} autoComplete="email" />
      <InputField label="Telefone" name="phone" type="tel" defaultValue={customer?.phone ?? ""} maxLength={24} autoComplete="tel" />
      <InputField label="WhatsApp" name="whatsapp" type="tel" defaultValue={customer?.whatsapp ?? ""} maxLength={24} placeholder="Com DDI e DDD" />
      <SelectField label="Status" name="status" defaultValue={customer?.status ?? "active"}><option value="active">Ativo</option><option value="inactive">Inativo</option></SelectField>
      <TextField label="Observações internas" name="notes" defaultValue={customer?.notes ?? ""} maxLength={1000} rows={3} />
    </FieldGrid>
    <CheckboxField label="O cliente autorizou comunicações de cobrança pelo WhatsApp." name="contact_consent" defaultChecked={customer?.contact_consent} />
  </ActionForm>
}
