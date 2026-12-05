"use client"

import { startTransition, useActionState, type ReactNode } from "react"
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react"
import type { FormState } from "@/lib/commerce/forms"
import { initialState } from "@/lib/commerce/forms"
import styles from "./commerce.module.css"

export function StatusMessage({ state }: { state: FormState }) {
  if (state.error) return <div role="alert" className={styles.formNotice} data-type="error"><CircleAlert size={16} />{state.error}</div>
  if (state.success) return <div role="status" className={styles.formNotice} data-type="success"><CircleCheck size={16} />{state.success}</div>
  return null
}

export function ActionForm({ action, children, submitLabel, danger, compact, confirm, workspaceId }: {
  action: (state: FormState, form: FormData) => Promise<FormState>
  children: ReactNode
  submitLabel: string
  workspaceId: string
  danger?: boolean
  compact?: boolean
  confirm?: string
}) {
  const [state, formAction, pending] = useActionState(action, initialState)
  return <form action={formAction} className={compact ? styles.compactForm : styles.form}
    onSubmit={(event) => {
      event.preventDefault()
      if (pending || confirm && !window.confirm(confirm)) return
      const data = new FormData(event.currentTarget)
      startTransition(() => formAction(data))
    }}>
    <input type="hidden" name="workspace_id" value={workspaceId} />
    {children}
    <StatusMessage state={state} />
    <div className={styles.formButtons}>
      <button className={danger ? "button " + styles.danger : compact ? "button" : "button button-primary"} type="submit" disabled={pending}>
        {pending && <LoaderCircle size={15} className={styles.spinner} />}
        {pending ? "Salvando…" : submitLabel}
      </button>
    </div>
  </form>
}
