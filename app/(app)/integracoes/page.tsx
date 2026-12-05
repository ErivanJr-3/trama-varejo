import Link from "next/link";
import { FileText, MessageCircle, Plug } from "lucide-react";
import { can, getWorkspace } from "@/lib/workspace";
import { appOrigin } from "@/lib/auth-flow";
import { brCivilTime, dateBR, formatBRL } from "@/lib/integrations/domain";
import styles from "@/lib/integrations/page.module.css";
import { queueBoleto, reconcileBoleto, saveAsaas, saveWhatsApp, setIntegrationEnabled } from "./actions";

const outcomes = {
  permissao: "Seu perfil não permite esta alteração.",
  dados: "Verifique os campos informados.",
  asaas_conectado: "Credenciais verificadas e conexão Asaas salva.",
  whatsapp_conectado: "Número comercial verificado e conexão WhatsApp salva.",
  asaas_bloqueado: "Ambiente Asaas de produção desativado nesta instalação.",
  asaas_conexao: "O Asaas recusou a conexão. Confira a chave e o ambiente selecionado.",
  whatsapp_conexao: "A Meta recusou a conexão. Confira o token, o número e as permissões da conta.",
  infraestrutura: "Serviço temporariamente indisponível. Confira a configuração da instalação.",
  vinculo: "Confira se essa conta já está vinculada a outra organização ou a outro ambiente.",
  emissao_agendada: "Solicitação registrada na fila de emissão.",
  emissao_indisponivel: "A cobrança já mudou de situação ou a integração está indisponível.",
  sincronizacao_agendada: "Solicitação registrada na fila de conciliação.",
  organizacao_alterada: "A organização ativa mudou. Confira os dados antes de enviar novamente.",
  integracao_retomada: "Integração retomada.",
  integracao_pausada: "Novos envios pausados. A conciliação e o registro de eventos continuam.",
};

const issueStates: Record<string, string> = {
  queued: "Aguardando emissão", submitting: "Em processamento", issued: "Emitido",
  attention: "Revisão necessária", rejected: "Rejeitado", cancelled: "Cancelado",
};
const remoteStates: Record<string, string> = {
  PENDING: "Pendente", OVERDUE: "Vencido", CONFIRMED: "Confirmado", RECEIVED: "Recebido",
  RECEIVED_IN_CASH: "Confirmado em dinheiro", REFUNDED: "Estornado", DELETED: "Cancelado",
};

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ resultado?: string; receivable?: string }> }) {
  const { organization, role, supabase } = await getWorkspace();
  const owner = can(role, "integrations:manage");
  const finance = can(role, "finance:manage");
  const params = await searchParams;
  const outcome = params.resultado && Object.hasOwn(outcomes, params.resultado)
    ? outcomes[params.resultado as keyof typeof outcomes] : null;
  if (!can(role, "finance")) return (
    <section>
      <header className="page-heading"><div><h1>Integrações</h1><p>Configurações disponíveis aos responsáveis financeiros.</p></div></header>
      <Link href="/dashboard" className="button">Voltar ao dashboard</Link>
    </section>
  );
  const [settings, receivables, slips, events, failures] = await Promise.all([
    supabase.from("integration_settings").select("*").eq("organization_id", organization.id),
    supabase.from("receivables").select("id,amount_cents,due_date,installment_number,customers(name)")
      .eq("organization_id", organization.id).eq("status", "pending").eq("payment_method", "boleto").not("customer_id", "is", null)
      .gte("due_date", brCivilTime().date)
      .order("due_date").limit(150),
    supabase.from("bank_slips").select("*").eq("organization_id", organization.id).order("created_at", { ascending: false }).limit(50),
    owner ? supabase.from("webhook_events").select("provider,event_type,received_at,processed_at")
      .eq("organization_id", organization.id).order("received_at", { ascending: false }).limit(12) : null,
    finance ? supabase.from("background_jobs").select("id,kind,error_code,created_at")
      .eq("organization_id", organization.id).eq("state", "dead").order("created_at", { ascending: false }).limit(12) : null,
  ]);
  const asaas = settings.data?.find((setting) => setting.provider === "asaas");
  const whatsapp = settings.data?.find((setting) => setting.provider === "whatsapp");
  const pending = receivables.data?.filter((receivable) => !slips.data?.some((slip) => slip.receivable_id === receivable.id)) ?? [];
  const production = process.env.ALLOW_ASAAS_PRODUCTION === "true";
  const origin = appOrigin();
  return (
    <div className={styles.stack}>
      <header className="page-heading"><div><h1>Integrações</h1><p>Conecte os serviços de cobrança e comunicação da sua loja.</p></div></header>
      {outcome && <div role="status" className={styles.notice}>{outcome}</div>}
      {(settings.error || receivables.error || slips.error || events?.error || failures?.error) && (
        <div role="alert" className={styles.notice}>Parte dos dados está temporariamente indisponível.</div>
      )}
      {finance && <div className={styles.grid}>
        <section className={"card " + styles.panel}>
          <div className={styles.titleRow}>
            <h2><Plug aria-hidden="true" /> Asaas</h2>
            <span className={styles.badge + (asaas?.enabled ? " " + styles.connected : "")}>
              {asaas?.enabled ? (asaas.environment === "sandbox" ? "Sandbox conectado" : "Produção conectada") : asaas ? "Emissão pausada" : "Aguardando conexão"}
            </span>
          </div>
          <p>Emita boletos oficiais e concilie pagamentos da loja.</p>
          {owner && <form className={styles.form} action={saveAsaas}>
            <input type="hidden" name="organization_id" value={organization.id} />
            <label className="field">Ambiente<select name="environment" defaultValue={asaas?.environment ?? "sandbox"}>
              <option value="sandbox">Sandbox</option>
              {production && <option value="production">Produção</option>}
            </select></label>
            <label className="field">Chave de API<input name="token" type="password" required minLength={10} maxLength={512} autoComplete="new-password" /></label>
            <label className="field">Token do webhook<input name="webhook_token" type="password" required minLength={32} maxLength={128} autoComplete="new-password" />
              <small>Defina o mesmo token no painel do Asaas.</small>
            </label>
            <button className="button button-primary" type="submit">Verificar e salvar Asaas</button>
          </form>}
          {owner && asaas && <IntegrationAvailability organizationId={organization.id} provider="asaas" enabled={asaas.enabled} />}
          {owner && <div className={styles.endpoint}>Endpoint do webhook
            <code>{origin + "/api/integrations/asaas/" + organization.id}</code>
          </div>}
        </section>
        <section className={"card " + styles.panel}>
          <div className={styles.titleRow}>
            <h2><MessageCircle aria-hidden="true" /> WhatsApp Business</h2>
            <span className={styles.badge + (whatsapp?.enabled ? " " + styles.connected : "")}>{whatsapp?.enabled ? "Conectado" : whatsapp ? "Envios pausados" : "Aguardando conexão"}</span>
          </div>
          <p>{whatsapp?.configuration?.number ? "Número comercial " + whatsapp.configuration.number + "." : "Use modelos aprovados da API oficial da Meta."}</p>
          {owner && <form className={styles.form} action={saveWhatsApp}>
            <input type="hidden" name="organization_id" value={organization.id} />
            <label className="field">ID do número comercial<input name="phone_number_id" inputMode="numeric" required pattern="[0-9]{5,32}" defaultValue={whatsapp?.account_id ?? ""} /></label>
            <label className="field">ID da conta WhatsApp Business<input name="business_id" inputMode="numeric" required pattern="[0-9]{5,32}" defaultValue={whatsapp?.configuration?.business_id ?? ""} /></label>
            <label className="field">Token de acesso<input name="token" type="password" required minLength={10} maxLength={1024} autoComplete="new-password" /></label>
            <label className="field">Segredo do aplicativo Meta<input name="app_secret" type="password" required pattern="[a-fA-F0-9]{32}" autoComplete="new-password" /></label>
            <label className="field">Token de verificação<input name="verify_token" type="password" required minLength={32} maxLength={128} autoComplete="new-password" /></label>
            <button className="button button-primary" type="submit">Verificar e salvar WhatsApp</button>
          </form>}
          {owner && whatsapp && <IntegrationAvailability organizationId={organization.id} provider="whatsapp" enabled={whatsapp.enabled} />}
          {owner && <div className={styles.endpoint}>Endpoint do webhook
            <code>{origin + "/api/integrations/whatsapp/" + organization.id}</code>
          </div>}
        </section>
      </div>}
      <section id="boletos" className={"card " + styles.panel}>
        <div className={styles.titleRow}><h2><FileText aria-hidden="true" /> Boletos e conciliação</h2></div>
        {finance && <p>Selecione uma parcela de uma venda por boleto para entrar na fila de emissão.</p>}
        {finance && asaas?.enabled && pending.length > 0 && <form className={styles.form} action={queueBoleto}>
          <input type="hidden" name="organization_id" value={organization.id} />
          <label className="field">Conta a receber
            <select name="receivable_id" required defaultValue={pending.some((record) => record.id === params.receivable) ? params.receivable : ""}>
              <option value="" disabled>Escolher parcela</option>
              {pending.map((record) => {
                const customer = Array.isArray(record.customers) ? record.customers[0] : record.customers as { name: string } | null;
                return <option key={record.id} value={record.id}>{customer?.name ?? "Cliente"} · parcela {record.installment_number} · {formatBRL(record.amount_cents)} · {dateBR(record.due_date)}</option>;
              })}
            </select>
          </label>
          <button className="button button-primary" type="submit">Agendar emissão</button>
        </form>}
        {finance && (!asaas?.enabled || !pending.length) && <p className={styles.empty}>
          {asaas?.enabled ? "Nenhuma parcela disponível para emissão." : asaas ? "A emissão de boletos está pausada." : "Conecte o Asaas para solicitar emissões."}
        </p>}
        {!finance && !slips.data?.length && <p>Nenhum boleto registrado.</p>}
        {!!slips.data?.length && <div className="table-scroll">
          <table className={styles.table}>
            <thead><tr><th>Vencimento</th><th>Valor</th><th>Status</th><th>Acesso</th></tr></thead>
            <tbody>{slips.data.map((slip) => {
              const link = slip.invoice_url ?? slip.pdf_url;
              return <tr key={slip.id}>
                <td>{slip.due_date ? dateBR(slip.due_date) : "—"}</td>
                <td>{slip.value_cents ? formatBRL(slip.value_cents) : "—"}</td>
                <td>{slip.registration_cancelled ? "Registro cancelado" : remoteStates[slip.remote_status] ?? issueStates[slip.issue_state]}</td>
                <td><div className={styles.links}>
                  {link && <a href={link} target="_blank" rel="noopener noreferrer">Link oficial</a>}
                  {slip.pdf_url && slip.pdf_url !== link && <a href={slip.pdf_url} target="_blank" rel="noopener noreferrer">PDF</a>}
                  {slip.identification_field && <details><summary>Linha digitável</summary><input className="field" aria-label="Linha digitável" readOnly value={slip.identification_field} /></details>}
                  {finance && (slip.issue_state === "issued" || (slip.issue_state === "attention" && slip.remote_customer_id)) && <form action={reconcileBoleto}>
                    <input type="hidden" name="organization_id" value={organization.id} />
                    <input type="hidden" name="bank_slip_id" value={slip.id} />
                    <button className="button" type="submit">{slip.issue_state === "issued" ? "Atualizar" : "Consultar emissão"}</button>
                  </form>}
                </div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>}
      </section>
      {finance && Boolean(failures?.data?.length) && <section className={"card " + styles.panel}>
        <div className={styles.titleRow}><h2>Falhas de processamento</h2></div>
        <div className="table-scroll"><table className={styles.table}>
          <thead><tr><th>Operação</th><th>Código</th></tr></thead>
          <tbody>{failures?.data?.map((failure) => <tr key={failure.id}>
            <td>{jobLabels[failure.kind] ?? "Integração"}</td><td><code>{failure.error_code ?? "—"}</code></td>
          </tr>)}</tbody>
        </table></div>
      </section>}
      {owner && <section className={"card " + styles.panel}>
        <div className={styles.titleRow}><h2>Eventos recebidos</h2></div>
        {events?.data?.length ? <div className="table-scroll">
          <table className={styles.table}>
            <thead><tr><th>Provedor</th><th>Evento</th><th>Situação</th></tr></thead>
            <tbody>{events.data.map((event, index) => <tr key={String(index)}>
              <td>{event.provider === "asaas" ? "Asaas" : "WhatsApp"}</td><td>{event.event_type}</td><td>{event.processed_at ? "Processado" : "Na fila"}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>Nenhum webhook recebido.</p>}
      </section>}
    </div>
  );
}

const jobLabels: Record<string, string> = {
  issue_boleto: "Emissão de boleto",
  sync_boleto: "Conciliação de boleto",
  send_whatsapp: "Envio pelo WhatsApp",
  webhook_asaas: "Evento do Asaas",
  webhook_whatsapp: "Evento do WhatsApp",
};

function IntegrationAvailability({ organizationId, provider, enabled }: {
  organizationId: string; provider: "asaas" | "whatsapp"; enabled: boolean;
}) {
  return <form action={setIntegrationEnabled}>
    <input type="hidden" name="organization_id" value={organizationId} />
    <input type="hidden" name="provider" value={provider} />
    <input type="hidden" name="enabled" value={String(!enabled)} />
    <button className="button" type="submit">{enabled
      ? provider === "asaas" ? "Pausar novas emissões" : "Pausar novos envios"
      : "Retomar integração"}</button>
  </form>;
}
