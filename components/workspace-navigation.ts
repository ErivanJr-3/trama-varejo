import {
  ChartNoAxesCombined, CircleAlert, CircleDollarSign, ClipboardList, CreditCard, House, LayoutGrid,
  Package, Receipt, Settings, ShoppingBag, Truck, UsersRound, Workflow, Zap,
} from "lucide-react"

export const navigation = [
  { label: "Visão geral", items: [
    { href: "/dashboard", label: "Painel", icon: House, permission: null },
  ] },
  { label: "Comercial", items: [
    { href: "/vendas", label: "Vendas", icon: ShoppingBag, permission: "commercial" },
    { href: "/pdv", label: "Ponto de venda", icon: LayoutGrid, permission: "sales:manage" },
    { href: "/clientes", label: "Clientes", icon: UsersRound, permission: "commercial" },
    { href: "/produtos", label: "Produtos", icon: Package, permission: "products" },
    { href: "/estoque", label: "Estoque", icon: ClipboardList, permission: "stock" },
    { href: "/fornecedores", label: "Fornecedores", icon: Truck, permission: null, roles: ["owner", "manager", "finance", "stock"] },
    { href: "/compras", label: "Compras", icon: Package, permission: null, roles: ["owner", "manager", "finance", "stock"] },
  ] },
  { label: "Financeiro", items: [
    { href: "/financeiro", label: "Contas a receber", icon: CircleDollarSign, permission: "finance" },
    { href: "/despesas", label: "Contas a pagar", icon: Receipt, permission: "finance" },
    { href: "/inadimplencia", label: "Inadimplência", icon: CircleAlert, permission: "finance" },
    { href: "/relatorios", label: "Relatórios", icon: ChartNoAxesCombined, permission: "reports" },
  ] },
  { label: "Administração", items: [
    { href: "/automacoes", label: "Automações", icon: Zap, permission: "automation" },
    { href: "/integracoes", label: "Integrações", icon: Workflow, permission: "finance" },
    { href: "/configuracoes", label: "Configurações", icon: Settings, permission: "settings" },
    { href: "/assinatura", label: "Assinatura", icon: CreditCard, permission: "team" },
  ] },
] as const

export type NavigationItem = (typeof navigation)[number]["items"][number]
