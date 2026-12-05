import type { ComponentProps, ReactNode } from "react"
import styles from "./commerce.module.css"

export function FieldGrid({ children }: { children: ReactNode }) {
  return <div className={styles.fieldGrid}>{children}</div>
}

export function InputField({ label, wide, ...props }: ComponentProps<"input"> & { label: string; wide?: boolean }) {
  return <label className={styles.field} data-wide={wide || undefined}><span>{label}</span><input {...props} /></label>
}

export function SelectField({ label, wide, children, ...props }: ComponentProps<"select"> & { label: string; wide?: boolean }) {
  return <label className={styles.field} data-wide={wide || undefined}><span>{label}</span><select {...props}>{children}</select></label>
}

export function TextField({ label, ...props }: ComponentProps<"textarea"> & { label: string }) {
  return <label className={styles.field} data-wide><span>{label}</span><textarea {...props} /></label>
}

export function CheckboxField({ label, ...props }: ComponentProps<"input"> & { label: string }) {
  return <label className={styles.checkbox}><input {...props} type="checkbox" /><span>{label}</span></label>
}
