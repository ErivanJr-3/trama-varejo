import type { Metadata } from "next";
import Image from "next/image";
import { ArrowDown, ArrowRight, Boxes, ChartNoAxesCombined, CircleHelp, MessageCircle, ReceiptText, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { Brand } from "@/components/institutional/brand";
import { DemoPreview } from "@/components/institutional/demo-preview";
import styles from "@/components/institutional/institutional.module.css";

export const metadata: Metadata = {
  title: "Trama | Gestão para lojas de moda",
  description: "Gerencie vendas, estoque por cor e tamanho, clientes e contas a receber em uma plataforma para lojas de roupas.",
  openGraph: {
    title: "Trama | Gestão para lojas de moda",
    description: "Seu catálogo, estoque, vendas e financeiro em um só lugar.",
    locale: "pt_BR",
    type: "website",
  },
};

const capabilities = [
  { icon: Boxes, title: "Estoque por cor e tamanho", description: "Organize variações, acompanhe a quantidade de cada SKU e descubra o que precisa de reposição." },
  { icon: ShoppingBag, title: "Vendas ligadas ao estoque", description: "Registre uma venda no PDV, aplique descontos e dê baixa nas peças em uma única operação." },
  { icon: ChartNoAxesCombined, title: "Financeiro por vencimento", description: "Acompanhe parcelas e separe o que já entrou no caixa dos valores que ainda estão em aberto." },
];

const faqs = [
  {
    question: "Consigo cadastrar o mesmo produto em vários tamanhos?",
    answer: "Sim. Cadastre um produto e crie variações de cor e tamanho. Cada variação tem SKU, preço, custo e saldo próprios.",
  },
  {
    question: "Como cada loja vê seus próprios dados?",
    answer: "Cada loja tem um espaço de trabalho separado. O acesso aos registros depende da organização e das permissões atribuídas ao usuário.",
  },
  {
    question: "Como funcionam boletos e mensagens de cobrança?",
    answer: "Boletos dependem de uma conta Asaas configurada. Para enviar mensagens, a loja precisa de uma conta WhatsApp Business, modelos aprovados pela Meta e autorização de contato do cliente.",
  },
  {
    question: "Posso começar com dados de teste?",
    answer: "Sim. A demonstração nesta página usa dados ilustrativos. Em um espaço próprio, você pode cadastrar produtos e registrar vendas de teste antes de usar dados reais.",
  },
];

export default function HomePage() {
  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Brand />
          <nav aria-label="Navegação institucional" className={styles.nav}>
            <a href="#recursos">Recursos</a>
            <a href="#integracoes">Integrações</a>
            <a href="#planos">Planos</a>
            <a href="#duvidas">Dúvidas</a>
          </nav>
          <div className={styles.headerActions}>
            <Link className={styles.login} href="/entrar">Entrar</Link>
            <Link className={styles.button} href="/cadastro">Começar <ArrowRight size={15} /></Link>
          </div>
        </div>
      </header>

      <main id="conteudo">
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}><span aria-hidden="true" /> Gestão para lojas de moda</p>
            <h1>Seu estoque, suas vendas e seu <em>financeiro.</em></h1>
            <p className={styles.lead}>
              Controle peças por cor e tamanho, registre suas vendas e acompanhe cada parcela a receber em uma única plataforma.
            </p>
            <div className={styles.heroActions}>
              <Link className={`${styles.button} ${styles.largeButton}`} href="/cadastro">Criar conta <ArrowRight size={18} /></Link>
              <a className={styles.ghostButton} href="#recursos">Conhecer recursos <ArrowDown size={17} aria-hidden="true" /></a>
            </div>
          </div>
          <DemoPreview />
        </section>

        <section id="recursos" className={styles.section}>
          <div className={styles.sectionIntro}>
            <p className={styles.eyebrow}><span aria-hidden="true" /> Recursos</p>
            <h2>Do cadastro ao recebimento.</h2>
            <p>Reúna as tarefas do dia a dia da sua loja em um fluxo que vai do catálogo ao caixa.</p>
          </div>
          <div className={styles.capabilities}>
            {capabilities.map(({ icon: Icon, title, description }) => (
              <article key={title}>
                <span className={styles.featureIcon}><Icon size={22} aria-hidden="true" /></span>
                <h3>{title}</h3><p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="integracoes" className={`${styles.section} ${styles.integrationSection}`}>
          <div className={styles.integrationImage}>
            <Image src="/trama-boutique.webp" alt="Lojista organizando roupas em uma arara" fill sizes="(max-width: 780px) 95vw, 48vw" />
          </div>
          <div className={styles.integrationCopy}>
            <p className={styles.eyebrow}><span aria-hidden="true" /> Integrações</p>
            <h2>Acompanhe suas cobranças no mesmo lugar.</h2>
            <div className={styles.integrationItem}>
              <span className={styles.featureIcon}><ReceiptText size={21} aria-hidden="true" /></span>
              <div><h3>Asaas</h3><p>Configure o Asaas para emitir boletos e acompanhar seus pagamentos.</p></div>
            </div>
            <div className={styles.integrationItem}>
              <span className={styles.featureIcon}><MessageCircle size={21} aria-hidden="true" /></span>
              <div><h3>WhatsApp Business</h3><p>Configure modelos aprovados para enviar lembretes aos clientes que autorizaram o contato.</p></div>
            </div>
          </div>
        </section>

        <section id="planos" className={`${styles.section} ${styles.plan}`}>
          <div>
            <p className={styles.eyebrow}><span aria-hidden="true" /> Planos</p>
            <h2>Conheça a Trama para sua loja.</h2>
            <p>Crie um espaço de trabalho para avaliar a operação ou solicite uma demonstração para sua equipe.</p>
          </div>
          <div className={styles.planActions}>
            <Link className={`${styles.button} ${styles.largeButton}`} href="/cadastro">Iniciar avaliação <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link className={styles.secondaryButton} href="/demonstracao">Solicitar demonstração</Link>
          </div>
        </section>

        <section id="duvidas" className={`${styles.section} ${styles.faq}`}>
          <div className={styles.sectionIntro}>
            <p className={styles.eyebrow}><span aria-hidden="true" /> Dúvidas</p>
            <h2>Perguntas frequentes.</h2>
          </div>
          <div>
            {faqs.map(({ question, answer }) => (
              <details key={question}>
                <summary>{question}<CircleHelp size={18} aria-hidden="true" /></summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <Brand />
          <nav aria-label="Informações institucionais">
            <Link href="/demonstracao">Contato</Link>
            <Link href="/privacidade">Privacidade</Link>
            <Link href="/termos">Termos de uso</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
