import Link from "next/link";
import { CalendarClock, MessageCircle } from "lucide-react";
import { can, getWorkspace } from "@/lib/workspace";
import { automationSteps, type Step } from "@/lib/integrations/domain";
import styles from "@/lib/integrations/page.module.css";
import { cancelMessage, saveRule } from "./actions";

const results = {
  permissao: "Seu perfil não permite esta alteração.",
  dados: "Confira o nome do modelo e o idioma.",
  regra_salva: "Regra salva.",
  mensagem_cancelada: "Mensagem cancelada.",
  indisponivel: "Operação indisponível no momento.",
  organizacao_alterada: "A organização ativa mudou. Confira os dados antes de enviar novamente.",
};

const messageStatuses: Record<string, string> = {
  scheduled: "Agendada", sending: "Enviando", sent: "Enviada", delivered: "Entregue",
  read: "Lida", failed: "Falhou", cancelled: "Cancelada", attention: "Revisão necessária",
};
const sendTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function AutomationPage({ searchParams }: { searchParams: Promise<{ resultado?: string }> }) {
  const { role, organization, supabase } = await getWorkspace();
  const owner = can(role, "integrations:manage");
  const result = (await searchParams).resultado;
  if (!can(role, "automation")) return <div>
    <header className="page-heading"><div><h1>Automações</h1><p>Configurações disponíveis aos responsáveis financeiros.</p></div></header>
    <Link href="/dashboard" className="button">Voltar ao painel</Link>
  </div>;
  const [rules, messages, account] = await Promise.all([
    supabase.from("automation_rules").select("*").eq("organization_id", organization.id),
    supabase.from("whatsapp_messages").select("id,step,status,scheduled_at,sent_at,error_code")
      .eq("organization_id", organization.id).order("scheduled_at", { ascending: false }).limit(80),
    supabase.from("integration_settings").select("enabled").eq("organization_id", organization.id).eq("provider", "whatsapp").maybeSingle(),
  ]);
  const feedback = result && Object.hasOwn(results, result) ? results[result as keyof typeof results] : null;
  return (
    <div className={styles.stack}>
      <header className="page-heading">
        <div><h1>Automações</h1><p>Configure lembretes de cobrança e acompanhe os envios do WhatsApp.</p></div>
        <Link href="/integracoes" className="button"><MessageCircle aria-hidden="true" />Configurar WhatsApp</Link>
      </header>
      {feedback && <div role="status" className={styles.notice}>{feedback}</div>}
      {(rules.error || messages.error || account.error) && <div role="alert" className={styles.notice}>Parte dos dados está temporariamente indisponível.</div>}
      {(process.env.ENABLE_WHATSAPP_SEND !== "true" || !account.data?.enabled) && <div className={styles.notice}>
        {process.env.ENABLE_WHATSAPP_SEND !== "true" ? "Envios desativados neste ambiente." : account.data ? "Os envios desta loja estão pausados." : "Conecte o WhatsApp Business para ativar os envios."}
      </div>}
      <section className={"card " + styles.panel}>
        <div className={styles.titleRow}><h2><CalendarClock aria-hidden="true" /> Régua de cobrança</h2></div>
        <p>Envios entre 9h e 18h, no horário de São Paulo. Use o nome exato de um modelo aprovado na Meta.</p>
        {Object.entries(automationSteps).map(([step, label]) => {
          const rule = rules.data?.find((candidate) => candidate.step === step);
          return <div className={styles.rule} key={step}>
            {owner ? <form action={saveRule} className={styles.form}>
              <input type="hidden" name="organization_id" value={organization.id} />
              <div className={styles.ruleHeader}>
                <strong>{label}</strong><label className={styles.links}><input type="checkbox" name="enabled" defaultChecked={rule?.enabled ?? false} />Ativar</label>
              </div>
              <input type="hidden" name="step" value={step} />
              <div className={styles.ruleFields}>
                <label className="field">Modelo<input name="template_name" required pattern="[a-z0-9_]{1,128}" maxLength={128} defaultValue={rule?.template_name ?? ""} /></label>
                <label className="field">Idioma<input name="language_code" required pattern="[a-z]{2}(_[A-Z]{2})?" maxLength={5} defaultValue={rule?.language_code ?? "pt_BR"} /></label>
                <button className="button" type="submit" aria-label={"Salvar " + label.toLowerCase()}>Salvar</button>
              </div>
            </form> : <div className={styles.ruleHeader}><strong>{label}</strong><span className={styles.badge}>{rule?.enabled ? "Ativa" : "Desativada"}</span></div>}
          </div>;
        })}
      </section>
      <section className={"card " + styles.panel}>
        <div className={styles.titleRow}><h2><MessageCircle aria-hidden="true" /> Histórico de mensagens</h2></div>
        {messages.data?.length ? <div className="table-scroll">
          <table className={styles.table}>
            <thead><tr><th>Regra</th><th>Agendada para</th><th>Situação</th><th>Ações</th></tr></thead>
            <tbody>{messages.data.map((message) => <tr key={message.id}>
              <td>{automationSteps[message.step as Step]}</td>
              <td>{sendTime.format(new Date(message.scheduled_at))}</td>
              <td>{messageStatuses[message.status] ?? message.status}</td>
              <td>{message.status === "scheduled" && <form action={cancelMessage}>
                <input type="hidden" name="organization_id" value={organization.id} />
                <input type="hidden" name="id" value={message.id} /><button className="button" type="submit">Cancelar envio</button>
              </form>}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>Nenhuma mensagem agendada ou enviada.</p>}
      </section>
    </div>
  );
}
