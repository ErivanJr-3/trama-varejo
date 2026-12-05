import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/institutional/page-frame";
import styles from "@/components/institutional/institutional.module.css";

export const metadata: Metadata = { title: "Privacidade | Trama", robots: { index: false } };

export default function PrivacyPage() {
  return (
    <PageFrame>
      <main id="conteudo" className={styles.legal}>
        <h1>Política de privacidade</h1>
        <p className={styles.legalNotice}>Versão de homologação. A identificação do responsável, os prazos de retenção e o canal de atendimento precisam de validação antes do uso comercial.</p>

        <section>
          <h2>Dados usados pela plataforma</h2>
          <p>A Trama usa e-mail e dados da conta para autenticação, gestão de acesso e segurança. A utilização do formulário de demonstração registra o nome da loja, o e-mail e a autorização de contato. O controle de solicitações usa uma representação protegida do endereço de rede.</p>
        </section>

        <section>
          <h2>Dados registrados pela loja</h2>
          <p>Cada loja administra o cadastro de seus clientes, o histórico de compras e os dados necessários para cobrar e receber pagamentos. A loja deve definir a finalidade e a base legal aplicáveis a esses registros, limitar o acesso de sua equipe e manter as preferências de comunicação atualizadas.</p>
        </section>

        <section>
          <h2>Infraestrutura e integrações</h2>
          <p>A hospedagem e a autenticação dependem da infraestrutura contratada. Quando a loja ativa o Asaas ou o WhatsApp Business, os dados necessários à cobrança ou à mensagem são encaminhados ao provedor correspondente.</p>
        </section>

        <section>
          <h2>Direitos sobre dados pessoais</h2>
          <p>Para solicitar informação, acesso, correção ou exclusão de dados de compras e cobranças, procure a loja responsável por esses registros. A loja deve avaliar a solicitação conforme a LGPD e as obrigações de retenção aplicáveis.</p>
          <p>As condições de avaliação estão nos <Link href="/termos">termos de uso</Link>.</p>
        </section>
      </main>
    </PageFrame>
  );
}
