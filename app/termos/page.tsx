import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/institutional/page-frame";
import styles from "@/components/institutional/institutional.module.css";

export const metadata: Metadata = { title: "Termos de uso | Trama", robots: { index: false } };

export default function TermsPage() {
  return (
    <PageFrame>
      <main id="conteudo" className={styles.legal}>
        <h1>Termos de uso</h1>
        <p className={styles.legalNotice}>Versão de homologação. A identificação do fornecedor, a vigência, as condições comerciais e os canais de suporte precisam de validação antes da contratação.</p>

        <section>
          <h2>Uso da avaliação</h2>
          <p>A avaliação permite testar a gestão de clientes, produtos, estoque, vendas e contas a receber. Use dados de teste e as modalidades de homologação ao configurar serviços externos.</p>
        </section>

        <section>
          <h2>Responsabilidades da loja</h2>
          <p>A loja administra as contas de sua equipe e revisa as permissões conforme as atribuições de cada colaborador. Também é responsável pela exatidão dos registros e pela autorização das comunicações aos clientes.</p>
        </section>

        <section>
          <h2>Serviços integrados</h2>
          <p>As funcionalidades de cobrança e envio de mensagens dependem de configuração, credenciais e condições de uso do Asaas e do WhatsApp Business. Os comprovantes gerados pela plataforma documentam operações comerciais. A emissão fiscal segue os procedimentos aplicáveis à loja.</p>
        </section>

        <section>
          <h2>Privacidade</h2>
          <p>Consulte como os dados são usados durante a avaliação na <Link href="/privacidade">política de privacidade</Link>.</p>
        </section>
      </main>
    </PageFrame>
  );
}
