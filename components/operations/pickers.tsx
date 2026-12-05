"use client"

import { useEffect, useState } from "react"
import { InputField, SelectField } from "@/components/commerce/fields"
import type { SelectOption } from "@/lib/operations/types"

export function useOptions<T extends SelectOption>(kind: "supplier" | "variant", query: string) {
  const [result, setResult] = useState<{ query: string; records: T[]; failed: boolean }>()
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/operacoes/busca?" + new URLSearchParams({ kind, q: query }), { signal: controller.signal })
        if (!response.ok) throw new Error("Busca indisponível")
        setResult({ query, records: await response.json() as T[], failed: false })
      } catch {
        if (!controller.signal.aborted) setResult({ query, records: [], failed: true })
      }
    }, query ? 200 : 0)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [kind, query])
  const current = result?.query === query ? result : null
  return { records: current?.records ?? [], failed: current?.failed, loading: !current }
}

export function SupplierPicker({ initial, required = false }: { initial?: SelectOption; required?: boolean }) {
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<SelectOption | undefined>(initial)
  const { records, failed, loading } = useOptions("supplier", query)
  const options = selected && !records.some(option => option.id === selected.id) ? [selected, ...records] : records
  return <>
    <InputField type="search" label="Buscar fornecedor" value={query} maxLength={80} onChange={event => setQuery(event.target.value)} />
    <SelectField label="Fornecedor" name="supplier" value={selected?.id ?? ""} required={required}
      onChange={event => setSelected(options.find(option => option.id === event.target.value))}>
      <option value="">{loading ? "Buscando…" : required ? "Selecione um fornecedor" : "Sem fornecedor"}</option>
      {options.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
    </SelectField>
    {failed && <p role="alert" className="muted">Falha ao carregar fornecedores. Tente outra busca.</p>}
  </>
}
