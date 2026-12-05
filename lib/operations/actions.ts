"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { centsFromInput, today } from "@/lib/commerce/format"
import type { FormState } from "@/lib/commerce/forms"
import { getWorkspace } from "@/lib/workspace"
import { canManagePayables, canManageSuppliers, canReceivePurchases, expenseCategories, type ExpenseCategory } from "./types"

const uuid = z.guid()
const optionalId = z.union([uuid, z.literal("")]).transform(id => id || null)
const optionalText = (max: number) => z.string().trim().max(max).transform(value => value || null)
const supplierSchema = z.object({
  id: optionalId,
  name: z.string().trim().min(2, "Informe o nome do fornecedor.").max(160),
  document: z.string().trim().max(24).transform(value => value.replace(/\D/g, ""))
    .refine(value => !value || value.length === 11 || value.length === 14, "Informe um CPF ou CNPJ com 11 ou 14 dígitos.")
    .transform(value => value || null),
  contact_name: optionalText(100),
  email: z.union([z.literal(""), z.email("Informe um e-mail válido.").max(254)]).transform(value => value.toLowerCase() || null),
  phone: optionalText(32),
  notes: optionalText(1500),
  status: z.enum(["active", "inactive"]),
})
const positiveCents = z.string().transform(centsFromInput).refine(value => Number.isSafeInteger(value) && value > 0, "Informe um valor válido maior que zero.")
const payableSchema = z.object({
  id: optionalId,
  request: uuid,
  supplier: optionalId,
  description: z.string().trim().min(2, "Informe a descrição da despesa.").max(200),
  category: z.custom<ExpenseCategory>(value => typeof value === "string" && Object.hasOwn(expenseCategories, value), "Selecione uma categoria válida."),
  amount: positiveCents,
  due_on: z.iso.date("Informe um vencimento válido."),
})
const payableStatusSchema = z.object({
  id: uuid,
  cancel: z.enum(["0", "1"]),
  paid_on: z.union([z.literal(""), z.iso.date()]),
  reference: z.union([z.literal(""), z.string().trim().min(2).max(100)]),
})
const purchaseSchema = z.object({
  request: uuid,
  supplier: uuid,
  expected_on: z.iso.date("Informe a previsão de entrega."),
  due_on: z.iso.date("Informe um vencimento válido."),
})
const purchaseLinesSchema = z.array(z.object({
  variant_id: uuid,
  quantity: z.coerce.number().int().min(1).max(10000),
  unit_cost_cents: positiveCents.refine(cents => cents <= 1000000000),
})).min(1, "Adicione ao menos uma variação.").max(30)

const fields = (form: FormData, names: string[]) => Object.fromEntries(names.map(name => [name, form.get(name) ?? ""]))
const noAccess = { error: "Você não tem permissão para realizar esta ação." }
const workspaceChanged = { error: "A loja ativa mudou. Recarregue o formulário para continuar." }
const invalid = (error: z.ZodError) => ({ error: error.issues[0]?.message ?? "Revise os campos do formulário." })

function databaseFailure(error: { code?: string; message: string }): FormState {
  if (error.code === "42501") return noAccess
  if (error.code === "23505") return { error: "Já existe um registro com esses dados." }
  if (error.code === "23503") return { error: "Selecione um fornecedor da sua loja." }
  if (error.code === "22023") return { error: error.message }
  return { error: "Não foi possível salvar. Confira os dados e tente novamente." }
}

export async function saveSupplier(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return workspaceChanged
  if (!canManageSuppliers(role)) return noAccess
  const parsed = supplierSchema.safeParse(fields(form, ["id", "name", "document", "contact_name", "email", "phone", "notes", "status"]))
  if (!parsed.success) return invalid(parsed.error)
  const { id, status, ...data } = parsed.data
  const result = id
    ? await supabase.from("suppliers").update({ ...data, status }).eq("organization_id", organization.id).eq("id", id).select("id").maybeSingle()
    : await supabase.from("suppliers").insert({ ...data, organization_id: organization.id }).select("id").single()
  if (result.error) return databaseFailure(result.error)
  if (!result.data) return { error: "Fornecedor não encontrado." }
  revalidatePath("/fornecedores")
  redirect("/fornecedores/" + result.data.id)
}

export async function savePayable(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return workspaceChanged
  if (!canManagePayables(role)) return noAccess
  const parsed = payableSchema.safeParse(fields(form, ["id", "request", "supplier", "description", "category", "amount", "due_on"]))
  if (!parsed.success) return invalid(parsed.error)
  const value = parsed.data
  const { data, error } = await supabase.rpc("save_payable", {
    p_organization_id: organization.id,
    p_id: value.id,
    p_request_id: value.request,
    p_supplier_id: value.supplier,
    p_description: value.description,
    p_category: value.category,
    p_amount_cents: value.amount,
    p_due_on: value.due_on,
  })
  if (error) return databaseFailure(error)
  revalidatePath("/despesas")
  redirect("/despesas/" + data)
}

export async function closePayable(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return workspaceChanged
  if (!canManagePayables(role)) return noAccess
  const parsed = payableStatusSchema.safeParse(fields(form, ["id", "cancel", "paid_on", "reference"]))
  if (!parsed.success) return invalid(parsed.error)
  const value = parsed.data
  if (value.cancel === "0" && (!value.paid_on || value.paid_on > today())) {
    return { error: "Informe a data de um pagamento já realizado." }
  }
  const { error } = await supabase.rpc("close_payable", {
    p_organization_id: organization.id,
    p_id: value.id,
    p_cancel: value.cancel === "1",
    p_paid_on: value.paid_on || null,
    p_reference: value.reference || null,
  })
  if (error) return databaseFailure(error)
  revalidatePath("/despesas")
  return { success: value.cancel === "1" ? "Despesa cancelada." : "Pagamento registrado no controle interno." }
}

export async function createPurchase(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return workspaceChanged
  if (!canManageSuppliers(role)) return noAccess
  const purchase = purchaseSchema.safeParse(fields(form, ["request", "supplier", "expected_on", "due_on"]))
  if (!purchase.success) return invalid(purchase.error)
  const quantities = form.getAll("quantity")
  const costs = form.getAll("cost")
  const lines = purchaseLinesSchema.safeParse(form.getAll("variant").map((variant, index) => ({
    variant_id: variant,
    quantity: quantities[index],
    unit_cost_cents: costs[index],
  })))
  if (!lines.success) return invalid(lines.error)
  const { data, error } = await supabase.rpc("create_purchase_order", {
    p_organization_id: organization.id,
    p_request_id: purchase.data.request,
    p_supplier_id: purchase.data.supplier,
    p_expected_on: purchase.data.expected_on,
    p_due_on: purchase.data.due_on,
    p_items: lines.data,
  })
  if (error) return databaseFailure(error)
  revalidatePath("/compras")
  redirect("/compras/" + data)
}

export async function closePurchase(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return workspaceChanged
  const id = uuid.safeParse(form.get("id"))
  const cancel = z.enum(["0", "1"]).safeParse(form.get("cancel"))
  if (!id.success || !cancel.success) return { error: "Pedido inválido." }
  if (!(cancel.data === "1" ? canManageSuppliers(role) : canReceivePurchases(role))) return noAccess
  const { error } = await supabase.rpc("close_purchase_order", {
    p_organization_id: organization.id, p_id: id.data, p_cancel: cancel.data === "1",
  })
  if (error) return databaseFailure(error)
  for (const path of ["/compras", "/despesas", "/estoque", "/dashboard", "/produtos"]) revalidatePath(path)
  return { success: cancel.data === "1" ? "Pedido cancelado." : "Mercadorias recebidas. Estoque atualizado e despesa registrada." }
}
