import { AppShell } from "@/components/app-shell"
import { navigation } from "@/components/workspace-navigation"
import { can, getWorkspace, roleLabels } from "@/lib/workspace"

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, role, organization, memberships } = await getWorkspace()
  const visible = navigation.flatMap(group => group.items
    .filter(item => "roles" in item ? item.roles.some(allowed => allowed === role) : !item.permission || can(role, item.permission))
    .map(item => item.href))
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date())
  const [overdue, outOfStock] = await Promise.all([
    can(role, "finance")
      ? supabase.from("receivables").select("id", { count: "exact", head: true })
        .eq("organization_id", organization.id).eq("status", "pending").lt("due_date", today)
      : null,
    can(role, "stock")
      ? supabase.from("product_variants").select("id", { count: "exact", head: true })
        .eq("organization_id", organization.id).eq("stock", 0)
      : null,
  ])
  const notices = [
    ...(overdue?.count ? [{ text: `${overdue.count} ${overdue.count === 1 ? "parcela vencida" : "parcelas vencidas"}`, href: "/financeiro" }] : []),
    ...(outOfStock?.count ? [{ text: `${outOfStock.count} ${outOfStock.count === 1 ? "variação sem estoque" : "variações sem estoque"}`, href: "/estoque" }] : []),
  ]
  const demo = Boolean(process.env.TRAMA_DEMO_EMAIL && process.env.TRAMA_DEMO_EMAIL === user.email && !process.env.VERCEL)
  return <AppShell allowed={visible} organization={organization} organizations={memberships.map(member => member.organization)}
    email={user.email ?? "Conta"} role={roleLabels[role]} notices={notices} demo={demo}>{children}</AppShell>
}
