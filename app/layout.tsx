import type { Metadata } from "next"
import "@fontsource-variable/inter"
import "@fontsource-variable/manrope"
import "./globals.css"

export const metadata: Metadata = {
  title: { default: "Trama — Gestão de moda", template: "%s | Trama" },
  description: "Gestão de vendas, estoque e financeiro para lojas de moda.",
  applicationName: "Trama",
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <a className="skip-link" href="#conteudo">Ir para o conteúdo</a>
        {children}
      </body>
    </html>
  )
}
