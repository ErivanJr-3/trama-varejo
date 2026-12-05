"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { getWorkspace } from "@/lib/workspace"
import { MAX_UNITS_PER_SALE_ITEM } from "./checkout"
import { centsFromInput, today } from "./format"
import type { FormState } from "./forms"
import { canCancelSale, canCreateSale, canManageCustomers, canManageFinance, canManageInventory } from "./roles"

const uuid = z.guid("Identificador inválido.")
const title = z.string().trim().min(2, "Informe um nome com pelo menos 2 caracteres.").max(160)
const optionalText = (limit: number) => z.string().trim().max(limit).transform(value => value || null)
const optionalEmail = z.union([z.literal(""), z.string().email("Informe um e-mail válido.").max(254)])
  .transform(value => value.toLowerCase() || null)
const documentSchema = z.string().trim().max(24).transform(value => value.replace(/\D/g, ""))
  .refine(value => !value || value.length === 11 || value.length === 14, "Informe um CPF ou CNPJ válido.")
  .transform(value => value || null)
const phone = z.string().trim().max(24).transform(value => value.replace(/\D/g, ""))
  .refine(value => !value || value.length >= 10 && value.length <= 15, "Informe um telefone com DDD.")
  .transform(value => value || null)

const customerSchema = z.object({
  name: title,
  email: optionalEmail,
  document: documentSchema,
  phone,
  whatsapp: phone,
  notes: optionalText(1000),
  status: z.enum(["active", "inactive"]),
})

const productSchema = z.object({
  name: title,
  category: optionalText(80),
  brand: optionalText(80),
  description: optionalText(1500),
})

const currency = z.string().transform(centsFromInput).refine(Number.isSafeInteger, "Informe um valor monetário válido.")
const nonnegative = z.coerce.number().int().min(0).max(1000000000)
const variantFieldsSchema = z.object({
  sku: z.string().trim().min(1, "Informe o SKU.").max(100),
  barcode: optionalText(64),
  color: z.string().trim().min(1, "Informe a cor.").max(64),
  size: z.string().trim().min(1, "Informe o tamanho.").max(48),
  cost: currency.refine(value => value <= 1000000000, "Informe um custo de até R$ 10 milhões."),
  price: currency.refine(value => value > 0 && value <= 1000000000, "Informe um preço entre R$ 0,01 e R$ 10 milhões."),
  minimum: nonnegative,
})
const variantSchema = variantFieldsSchema.extend({ stock: nonnegative })

const inventorySchema = z.object({
  variant: uuid,
  quantity: z.coerce.number().int().min(1).max(1000000),
  direction: z.enum(["in", "out"]),
  reason: z.string().trim().min(3, "Informe o motivo da movimentação.").max(300),
})

const paymentMethod = z.enum(["cash", "pix", "credit_card", "debit_card", "boleto", "store_credit"])
const saleSchema = z.object({
  request: uuid,
  customer: z.union([uuid, z.literal("")]),
  items: z.array(z.object({ variant_id: uuid, quantity: z.number().int().min(1).max(MAX_UNITS_PER_SALE_ITEM) })).min(1, "Adicione um produto.").max(100),
  method: paymentMethod,
  discount: currency,
  dueDate: z.union([z.iso.date(), z.literal("")]),
  installments: z.coerce.number().int().min(1).max(24),
})

function fields(form: FormData, keys: string[]) {
  return Object.fromEntries(keys.map(key => [key, form.get(key) ?? ""]))
}

function invalid(error: z.ZodError): FormState {
  return { error: error.issues[0]?.message ?? "Revise os dados do formulário." }
}

const changedWorkspace: FormState = { error: "A loja selecionada mudou. Recarregue a página antes de continuar." }

function dbError(error: { code?: string; message: string }): FormState {
  if (error.code === "23505") return { error: "Já existe um registro com esses mesmos dados na loja." }
  if (error.code === "42501") return { error: "Você não tem permissão para realizar esta ação." }
  if (/stock|estoque/i.test(error.message)) return { error: "Estoque insuficiente ou indisponível para essa movimentação." }
  if (/discount|desconto/i.test(error.message)) return { error: "O desconto informado é inválido para esta venda." }
  if (/customer|cliente/i.test(error.message)) return { error: "Selecione um cliente ativo da sua loja." }
  if (/external|asaas|boleto|receiv|pagamento/i.test(error.message)) return { error: "O estado da cobrança impede esta operação." }
  return { error: "A operação não pôde ser concluída. Revise os dados e tente novamente." }
}

export async function saveCustomer(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canManageCustomers(role)) return { error: "Você não pode alterar clientes." }
  const parsed = customerSchema.safeParse(fields(form, ["name", "email", "document", "phone", "whatsapp", "notes", "status"]))
  if (!parsed.success) return invalid(parsed.error)
  const id = String(form.get("id") ?? "")
  if (id && !uuid.safeParse(id).success) return { error: "Cliente inválido." }
  const value = { ...parsed.data, contact_consent: form.get("contact_consent") === "on" }
  const { data, error } = id
    ? await supabase.from("customers").update(value).eq("organization_id", organization.id).eq("id", id).select("id").maybeSingle()
    : await supabase.from("customers").insert({ ...value, organization_id: organization.id }).select("id").single()
  if (error) return dbError(error)
  if (!data) return { error: "Cliente não encontrado." }
  revalidatePath("/clientes")
  redirect("/clientes/" + data.id)
}

export async function createProduct(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canManageInventory(role)) return { error: "Você não pode cadastrar produtos." }
  const product = productSchema.safeParse(fields(form, ["name", "category", "brand", "description"]))
  const variant = variantSchema.safeParse(fields(form, ["sku", "barcode", "color", "size", "cost", "price", "stock", "minimum"]))
  if (!product.success) return invalid(product.error)
  if (!variant.success) return invalid(variant.error)
  const { name, category, brand, description } = product.data
  const { data, error } = await supabase.rpc("create_product_with_variant", {
    p_organization_id: organization.id, p_name: name, p_category: category, p_brand: brand,
    p_description: description, ...variantArguments(variant.data),
  })
  if (error) return dbError(error)
  revalidatePath("/produtos")
  revalidatePath("/estoque")
  redirect("/produtos/" + data)
}

function variantArguments(value: z.infer<typeof variantSchema>) {
  return {
    p_sku: value.sku,
    p_barcode: value.barcode,
    p_color: value.color,
    p_size: value.size,
    p_cost_cents: value.cost,
    p_price_cents: value.price,
    p_stock: value.stock,
    p_minimum_stock: value.minimum,
  }
}

export async function addVariant(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canManageInventory(role)) return { error: "Você não pode cadastrar variações." }
  const id = uuid.safeParse(form.get("product_id"))
  if (!id.success) return invalid(id.error)
  const variant = variantSchema.safeParse(fields(form, ["sku", "barcode", "color", "size", "cost", "price", "stock", "minimum"]))
  if (!variant.success) return invalid(variant.error)
  const { error } = await supabase.rpc("add_product_variant", {
    p_organization_id: organization.id, p_product_id: id.data, ...variantArguments(variant.data),
  })
  if (error) return dbError(error)
  revalidatePath("/produtos/" + id.data)
  revalidatePath("/estoque")
  return { success: "Variação cadastrada." }
}

export async function updateVariant(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canManageInventory(role)) return { error: "Você não pode alterar variações." }
  const values = variantFieldsSchema.extend({ id: uuid, product_id: uuid })
    .safeParse(fields(form, ["id", "product_id", "sku", "barcode", "color", "size", "cost", "price", "minimum"]))
  if (!values.success) return invalid(values.error)
  const { id, product_id, sku, barcode, color, size, cost, price, minimum } = values.data
  const { data, error } = await supabase.from("product_variants").update({
    sku, barcode, color, size, cost_cents: cost, price_cents: price, minimum_stock: minimum,
  }).eq("organization_id", organization.id).eq("product_id", product_id).eq("id", id).select("id").maybeSingle()
  if (error) return dbError(error)
  if (!data) return { error: "Variação não encontrada." }
  revalidatePath("/produtos")
  revalidatePath("/produtos/" + product_id)
  revalidatePath("/estoque")
  return { success: "Variação atualizada." }
}

export async function updateProduct(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canManageInventory(role)) return { error: "Você não pode alterar produtos." }
  const values = productSchema.extend({ status: z.enum(["active", "inactive"]), id: uuid })
    .safeParse(fields(form, ["id", "name", "category", "brand", "description", "status"]))
  if (!values.success) return invalid(values.error)
  const { id, ...updates } = values.data
  const { data, error } = await supabase.from("products").update(updates)
    .eq("organization_id", organization.id).eq("id", id).select("id").maybeSingle()
  if (error) return dbError(error)
  if (!data) return { error: "Produto não encontrado." }
  revalidatePath("/produtos")
  revalidatePath("/produtos/" + id)
  return { success: "Produto atualizado." }
}

export async function adjustStock(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canManageInventory(role)) return { error: "Você não pode movimentar estoque." }
  const values = inventorySchema.safeParse(fields(form, ["variant", "quantity", "direction", "reason"]))
  if (!values.success) return invalid(values.error)
  const { variant, quantity, direction, reason } = values.data
  const { error } = await supabase.rpc("adjust_inventory", {
    p_organization_id: organization.id, p_variant_id: variant,
    p_quantity: direction === "out" ? -quantity : quantity, p_reason: reason,
  })
  if (error) return dbError(error)
  revalidatePath("/estoque")
  revalidatePath("/produtos")
  return { success: "Movimentação registrada." }
}

export async function recordSale(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canCreateSale(role)) return { error: "Você não pode registrar vendas." }
  let items: unknown
  try {
    items = JSON.parse(String(form.get("items") ?? ""))
  } catch {
    return { error: "Revise os itens da venda." }
  }
  const values = saleSchema.safeParse({ ...fields(form, ["request", "customer", "method", "discount", "dueDate", "installments"]), items })
  if (!values.success) return invalid(values.error)
  const sale = values.data
  const deferred = sale.method === "boleto" || sale.method === "store_credit"
  const cardInstallments = sale.method === "credit_card" && sale.installments > 1
  if (deferred && !sale.customer) return { error: "Selecione o cliente para uma venda a prazo." }
  if ((deferred || cardInstallments) && (!sale.dueDate || sale.dueDate < today())) return { error: "Informe um vencimento a partir de hoje." }
  const { data, error } = await supabase.rpc("record_sale", {
    p_organization_id: organization.id, p_customer_id: sale.customer || null,
    p_items: sale.items, p_payment_method: sale.method, p_discount_cents: sale.discount,
    p_first_due_date: deferred || cardInstallments ? sale.dueDate : today(), p_installments: deferred || cardInstallments ? sale.installments : 1,
    p_request_id: sale.request,
  })
  if (error) return dbError(error)
  revalidatePath("/vendas")
  revalidatePath("/dashboard")
  revalidatePath("/estoque")
  revalidatePath("/financeiro")
  redirect("/vendas/" + data)
}

export async function cancelSale(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canCancelSale(role)) return { error: "Você não pode cancelar vendas." }
  const values = z.object({ id: uuid, reason: z.string().trim().min(3, "Informe o motivo do cancelamento.").max(300) })
    .safeParse(fields(form, ["id", "reason"]))
  if (!values.success) return invalid(values.error)
  const { error } = await supabase.rpc("cancel_sale", {
    p_organization_id: organization.id, p_sale_id: values.data.id, p_reason: values.data.reason,
  })
  if (error) return dbError(error)
  revalidatePath("/vendas/" + values.data.id)
  revalidatePath("/vendas")
  revalidatePath("/estoque")
  revalidatePath("/financeiro")
  revalidatePath("/dashboard")
  return { success: "Venda cancelada e estoque devolvido." }
}

export async function settleReceivable(_: FormState, form: FormData): Promise<FormState> {
  const { supabase, organization, role } = await getWorkspace()
  if (form.get("workspace_id") !== organization.id) return changedWorkspace
  if (!canManageFinance(role)) return { error: "Você não pode registrar recebimentos." }
  const id = uuid.safeParse(form.get("id"))
  if (!id.success) return invalid(id.error)
  const { error } = await supabase.rpc("settle_receivable", { p_organization_id: organization.id, p_receivable_id: id.data })
  if (error) return dbError(error)
  revalidatePath("/financeiro")
  revalidatePath("/dashboard")
  return { success: "Recebimento registrado." }
}
