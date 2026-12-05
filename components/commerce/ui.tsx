import Link from "next/link"
import { ArrowLeft, ChevronLeft, ChevronRight, CircleAlert, PackageOpen, Search } from "lucide-react"
import type { ReactNode } from "react"
import { PAGE_SIZE, statusLabels } from "@/lib/commerce/format"
import styles from "./commerce.module.css"

export function PageHeading({ title, description, actions, back }: {
  title: string
  description?: string
  actions?: ReactNode
  back?: { href: string; label: string }
}) {
  return <div className={styles.heading}>
    <div>
      {back && <Link href={back.href} className={styles.back}><ArrowLeft size={14} />{back.label}</Link>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
    {actions && <div className={styles.actions}>{actions}</div>}
  </div>
}

export function Section({ title, description, actions, children }: { title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  return <section className={styles.section} aria-label={title}>
    <div className={styles.sectionHeading}>
      <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
      {actions}
    </div>
    {children}
  </section>
}

export function Status({ value, label }: { value: string; label?: string }) {
  const tone = ["active", "received", "completed"].includes(value)
    ? "green" : value === "overdue" ? "red" : ["pending", "confirmed"].includes(value) ? "yellow" : "gray"
  return <span className={styles.status} data-tone={tone}>{label ?? statusLabels[value] ?? value}</span>
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className={styles.empty}>
    <div className={styles.emptyIcon}><PackageOpen size={23} strokeWidth={1.6} /></div>
    <strong>{title}</strong>
    {children && <p>{children}</p>}
    {action}
  </div>
}

export function QueryError() {
  return <div role="alert" className={styles.queryError}><CircleAlert size={18} /><div><strong>Não foi possível carregar os dados.</strong><p>Atualize a página para tentar novamente.</p></div></div>
}

export function SearchBar({ action, defaultValue, placeholder, children }: {
  action: string
  defaultValue: string
  placeholder: string
  children?: ReactNode
}) {
  return <form action={action} method="get" className={styles.searchBar}>
    <label className={styles.search}>
      <Search size={17} />
      <input aria-label="Buscar registros" type="search" name="q" defaultValue={defaultValue} placeholder={placeholder} maxLength={80} />
    </label>
    {children}
    <button className="button" type="submit">Filtrar</button>
  </form>
}

export function Pagination({ path, page, total, query }: { path: string; page: number; total: number; query?: Record<string, string> }) {
  const numPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  if (page === 1 && numPages <= 1) return null
  const href = (target: number) => path + "?" + new URLSearchParams({ ...query, page: String(target) }).toString()
  return <nav className={styles.pagination} aria-label="Paginação">
    <span>Página {page} de {numPages} · {total} registros</span>
    <div>
      {page > 1 && <Link className="button" href={href(page - 1)} aria-label="Página anterior"><ChevronLeft size={16} />Anterior</Link>}
      {page < numPages && <Link className="button" href={href(page + 1)} aria-label="Próxima página">Próxima<ChevronRight size={16} /></Link>}
    </div>
  </nav>
}

export function Table({ labels, children }: { labels: ReactNode[]; children: ReactNode }) {
  return <div className={styles.tableScroll}>
    <table className={styles.table}>
      <thead><tr>{labels.map((label, i) => <th scope="col" key={i}>{label}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
}
