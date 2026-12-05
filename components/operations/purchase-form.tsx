"use client"

import { useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { FieldGrid, InputField, SelectField } from "@/components/commerce/fields"
import { ActionForm } from "@/components/commerce/form"
import { centsFromInput, money } from "@/lib/commerce/format"
import { createPurchase } from "@/lib/operations/actions"
import type { VariantOption } from "@/lib/operations/types"
import { SupplierPicker, useOptions } from "./pickers"
import styles from "./operations.module.css"

type Item = { option: VariantOption; quantity: string; cost: string }

export function PurchaseForm({ workspaceId, request, currentDate }: { workspaceId: string; request: string; currentDate: string }) {
  const [query, setQuery] = useState("")
  const [selection, setSelection] = useState("")
  const [items, setItems] = useState<Item[]>([])
  const { records, failed, loading } = useOptions<VariantOption>("variant", query)
  const available = records.filter(record => !items.some(item => item.option.id === record.id))
  const total = items.reduce((sum, item) => sum + (centsFromInput(item.cost) || 0) * Number(item.quantity), 0)
  function add() {
    const option = available.find(record => record.id === selection)
    if (!option || items.length >= 30) return
    setItems(current => [...current, { option, quantity: "1", cost: (option.costCents / 100).toFixed(2).replace(".", ",") }])
    setSelection("")
  }
  return <ActionForm action={createPurchase} submitLabel="Criar pedido de compra" workspaceId={workspaceId}>
    <input type="hidden" name="request" value={request} />
    <FieldGrid>
      <SupplierPicker required />
      <InputField label="Previsão de entrega" name="expected_on" type="date" defaultValue={currentDate} required />
      <InputField label="Vencimento da compra" name="due_on" type="date" defaultValue={currentDate} required />
    </FieldGrid>
    <div className={styles.purchasePicker}>
      <InputField label="Buscar produto ou SKU" type="search" value={query} maxLength={80}
        onChange={event => { setQuery(event.target.value); setSelection("") }} />
      <div className={styles.row}>
        <SelectField label="Variação da compra" value={selection} onChange={event => setSelection(event.target.value)}>
          <option value="">{loading ? "Buscando…" : "Selecionar variação"}</option>
          {available.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
        </SelectField>
        <button className="button" type="button" disabled={!selection || items.length >= 30} onClick={add}><Plus size={16} />Adicionar</button>
      </div>
      {failed && <p role="alert" className="muted">Não foi possível buscar variações.</p>}
      {!items.length && <p className="muted">Adicione as variações que serão compradas.</p>}
      {items.map(({ option, quantity, cost }) => <div className={styles.purchaseLine} key={option.id}>
        <input type="hidden" name="variant" value={option.id} />
        <strong>{option.label}</strong>
        <InputField label="Quantidade" name="quantity" type="number" min={1} max={10000} value={quantity} required
          onChange={event => setItems(current => current.map(item => item.option.id === option.id ? { ...item, quantity: event.target.value } : item))} />
        <InputField label="Custo unitário (R$)" name="cost" inputMode="decimal" maxLength={16} value={cost} required
          onChange={event => setItems(current => current.map(item => item.option.id === option.id ? { ...item, cost: event.target.value } : item))} />
        <button type="button" className="button" aria-label={`Remover ${option.label}`} onClick={() => setItems(current => current.filter(item => item.option.id !== option.id))}>
          <Trash2 size={17} />
        </button>
      </div>)}
      {items.length > 0 && <p className={styles.purchaseTotal}>Total <strong>{money(total)}</strong></p>}
    </div>
  </ActionForm>
}
