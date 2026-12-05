import type { Metadata } from "next"
import Link from "next/link"
import { BookOpen, Package, ReceiptText, UserRound } from "lucide-react"
import { can, getWorkspace } from "@/lib/workspace"

export const metadata: Metadata = { title: "Central de ajuda" }

export default async function HelpPage() {
  const { role } = await getWorkspace()
  const guides = [
    { title: "Cadastre seu catálogo", description: "Crie o produto, adicione as combinações de cor e tamanho e informe o estoque inicial de cada variação.", href: "/produtos", icon: Package, allowed: can(role, "products") },
    { title: "Registre uma venda", description: "Adicione as variações ao carrinho e escolha a forma de pagamento. A confirmação registra a venda e movimenta o estoque.", href: "/pdv", icon: ReceiptText, allowed: can(role, "sales:manage") },
    { title: "Acompanhe as parcelas", description: "Em Contas a receber, consulte o vencimento e o status de cada parcela. Boletos dependem da confirmação do Asaas.", href: "/financeiro", icon: BookOpen, allowed: can(role, "finance") },
    { title: "Proteja sua conta", description: "Na área de configuração, ative a autenticação multifator para adicionar uma etapa de verificação ao login.", href: "/configuracoes", icon: UserRound, allowed: true },
  ]
  return <>
    <header className="page-heading"><div><h1>Central de ajuda</h1><p>Como realizar as principais tarefas na Trama.</p></div></header>
    <div className="grid gap-3 sm:grid-cols-2">
      {guides.filter(guide => guide.allowed).map(guide => (
        <article key={guide.title} className="card p-5">
          <guide.icon size={20} className="mb-2 text-(--accent)" aria-hidden />
          <h2 className="text-lg font-extrabold">{guide.title}</h2>
          <p className="muted my-2">{guide.description}</p>
          <Link className="button mt-2" href={guide.href}>Abrir módulo</Link>
        </article>
      ))}
    </div>
  </>
}
