"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  ArrowDownRight, ArrowRight, Bell, ChevronDown, ChevronRight, ChevronsUpDown,
  CircleHelp, Command, Menu, Moon, PanelLeftClose, PanelLeftOpen,
  Plus, Search, Sun, X,
} from "lucide-react"
import { Brand } from "@/components/brand"
import { navigation } from "@/components/workspace-navigation"
import { signOut, switchOrganization } from "@/app/(auth)/actions"
import "./app-shell.css"

type Organization = { id: string; name: string; accentColor?: string }
type Notice = { text: string; href: string }

export function AppShell({
  children, allowed, organization, organizations, email, role, demo, notices,
}: {
  children: React.ReactNode
  allowed: string[]
  organization: Organization
  organizations: Organization[]
  email: string
  role: string
  demo: boolean
  notices: Notice[]
}) {
  const path = usePathname()
  const router = useRouter()
  const [collapsed, setCollapsed] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [dark, setDark] = useState(false)
  const [query, setQuery] = useState("")
  const search = useRef<HTMLDialogElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const showSearch = () => {
    setQuery("")
    search.current?.showModal()
    searchInput.current?.focus()
  }
  useEffect(() => {
    const theme = localStorage.getItem("trama-theme")
    if (theme === "dark") {
      document.documentElement.dataset.theme = "dark"
      const frame = requestAnimationFrame(() => setDark(true))
      return () => cancelAnimationFrame(frame)
    }
  }, [])
  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        showSearch()
      }
    }
    window.addEventListener("keydown", handleShortcut)
    return () => window.removeEventListener("keydown", handleShortcut)
  }, [])
  function toggleTheme() {
    const next = dark ? "light" : "dark"
    document.documentElement.dataset.theme = next
    localStorage.setItem("trama-theme", next)
    setDark(!dark)
  }
  const groups = navigation.map(group => ({
    ...group, items: group.items.filter(item => allowed.includes(item.href)),
  })).filter(group => group.items.length)
  const current = groups.flatMap(group => group.items)
    .find(item => path === item.href || path.startsWith(item.href + "/"))
  const matches = groups.flatMap(group => group.items)
    .filter(item => normalize(item.label).includes(normalize(query)))
  const initials = organization.name.split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase()).join("")
  const profileInitial = email.trim().charAt(0).toUpperCase() || "U"

  return (
    <div className={`workspace ${collapsed ? "workspace-collapsed" : ""}`}>
      {mobile && <button className="workspace-overlay" aria-label="Fechar menu" onClick={() => setMobile(false)} />}
      <aside className={`workspace-sidebar ${mobile ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <Link href="/dashboard" aria-label="Trama, painel" onClick={() => setMobile(false)}><Brand /></Link>
          <button className="icon-button collapse-menu" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expandir menu" : "Recolher menu"}>
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
          <button className="icon-button mobile-close" onClick={() => setMobile(false)} aria-label="Fechar menu"><X size={19} /></button>
        </div>
        <details className="workspace-picker">
          <summary>
            <span className="workspace-avatar" style={organization.accentColor ? { boxShadow: `inset 0 -2px ${organization.accentColor}` } : undefined}>{initials}</span>
            <span className="workspace-picker-copy"><strong>{organization.name}</strong><small>{demo ? "Loja de demonstração" : "Loja ativa"}</small></span>
            <ChevronsUpDown size={15} className="workspace-picker-arrow" aria-hidden />
          </summary>
          <div className="workspace-popover">
            <p>Suas organizações</p>
            {organizations.map(item => (
              <form key={item.id} action={switchOrganization}>
                <input type="hidden" name="organization_id" value={item.id} />
                <button type="submit" disabled={organization.id === item.id}>{item.name}{item.id === organization.id && <span>Atual</span>}</button>
              </form>
            ))}
          </div>
        </details>

        <nav className="sidebar-navigation" aria-label="Menu principal">
          {groups.map(group => (
            <div className="sidebar-group" key={group.label}>
              <div className="sidebar-group-label">{group.label}</div>
              {group.items.map(item => {
                const active = item.href === current?.href
                return (
                  <Link href={item.href} key={item.href} title={collapsed ? item.label : undefined}
                    onClick={() => setMobile(false)} aria-current={active ? "page" : undefined}>
                    <item.icon size={17} strokeWidth={1.9} aria-hidden />
                    <span>{item.label}</span>
                    {active && <ChevronRight size={14} aria-hidden className="active-nav-arrow" />}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <Link href="/ajuda" className="sidebar-help" onClick={() => setMobile(false)} title="Central de ajuda">
            <CircleHelp size={17} aria-hidden /><span>Central de ajuda</span><ArrowDownRight size={14} className="help-arrow" aria-hidden />
          </Link>
          <details className="profile-popover">
            <summary>
              <span className="profile-avatar" aria-hidden>{profileInitial}</span>
              <span className="profile-copy"><strong title={email}>{email.split("@")[0]}</strong><small>{role}</small></span>
              <ChevronDown className="profile-arrow" size={15} aria-hidden />
            </summary>
            <div className="workspace-popover">
              <p title={email}>{email}</p>
              {allowed.includes("/configuracoes") && <Link href="/configuracoes" onClick={() => setMobile(false)}>Minha conta</Link>}
              <form action={signOut}><button type="submit">Sair da conta</button></form>
            </div>
          </details>
        </div>
      </aside>

      <div className="workspace-main">
        <header className="workspace-topbar">
          <button className="icon-button mobile-toggle" onClick={() => setMobile(true)} aria-label="Abrir menu" aria-expanded={mobile}><Menu size={21} /></button>
          <nav className="topbar-breadcrumb" aria-label="Caminho">
            <Link href="/dashboard">Sua loja</Link><ChevronRight size={14} aria-hidden /><span>{current?.label ?? (path === "/buscar" ? "Busca" : "Ajuda")}</span>
          </nav>
          <div className="topbar-actions">
            {demo && <span className="topbar-demo"><span /> Demonstração</span>}
            <button className="topbar-search" onClick={showSearch} aria-label="Buscar no sistema">
              <Search size={16} aria-hidden /><span>Buscar</span><kbd><Command size={10} /> K</kbd>
            </button>
            <button className="icon-button theme-toggle" onClick={toggleTheme} aria-label={dark ? "Usar tema claro" : "Usar tema escuro"}>
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <details className="workspace-notifications">
              <summary className="icon-button" aria-label="Notificações"><Bell size={18} />{notices.length > 0 && <span className="unread-dot" />}</summary>
              <div className="workspace-popover"><p>Notificações</p>
                {notices.length
                  ? notices.map(notice => <Link key={notice.href} href={notice.href}>{notice.text}<ChevronRight size={14} /></Link>)
                  : <span className="muted notification-empty">Tudo em dia por aqui.</span>}
              </div>
            </details>
            {allowed.includes("/pdv") && <Link className="button button-primary header-sale" href="/pdv"><Plus size={16} /> <span>Nova venda</span></Link>}
          </div>
        </header>
        <main id="conteudo" className="workspace-content">{children}</main>
      </div>

      <dialog className="search-dialog card" ref={search} aria-label="Buscar no sistema" onClick={e => {
        if (e.target === search.current) search.current?.close()
      }}>
        <form className="search-dialog-field" onSubmit={event => {
          event.preventDefault()
          if (!query.trim()) return
          search.current?.close()
          router.push("/buscar?q=" + encodeURIComponent(query.trim()))
        }}>
          <Search size={19} />
          <input aria-label="O que você está procurando?" ref={searchInput} type="search" value={query}
            onChange={event => setQuery(event.target.value)} placeholder="Busque clientes, produtos ou páginas…" maxLength={80} />
          <button type="button" className="icon-button" onClick={() => search.current?.close()} aria-label="Fechar busca"><X size={18} /></button>
        </form>
        <div className="search-dialog-results">
          {query.trim().length > 1 && <Link href={"/buscar?q=" + encodeURIComponent(query.trim())} onClick={() => search.current?.close()}><Search size={17} /><span>Buscar registros para “{query.trim()}”</span><ArrowRight size={15} /></Link>}
          {matches.map(item => <Link href={item.href} key={item.href} onClick={() => search.current?.close()}><item.icon size={17} /><span>{item.label}</span><ArrowRight size={15} /></Link>)}
        </div>
      </dialog>
    </div>
  )
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")
}
