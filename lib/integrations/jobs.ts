import "server-only";
import { z } from "zod";
import { asaasApi, officialAsaasUrl, type AsaasPayment } from "./asaas";
import { brCivilTime, canSend, nextSendTime, normalizePhone, templateParameters, validCpfCnpj, type Step } from "./domain";
import { ProviderError } from "./http";
import { loadIntegration, requireOk, type Admin } from "./store";
import { whatsappApi } from "./whatsapp";

const kinds = ["issue_boleto", "sync_boleto", "send_whatsapp", "webhook_asaas", "webhook_whatsapp"] as const;
const jobsSchema = z.array(z.object({
  id: z.uuid(), organization_id: z.uuid(), attempts: z.number().int(),
  kind: z.enum(kinds), target: z.string(), claim_id: z.uuid(),
}));
type Job = z.infer<typeof jobsSchema>[number];
type AsaasApi = ReturnType<typeof asaasApi>;

class Attention extends Error {}
class Defer extends Error {
  constructor(readonly runAt: string) { super("job_deferred"); }
}

function afterMinutes(minutes: number) {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

export async function processIntegrationJobs(db: Admin) {
  requireOk(await db.rpc("enqueue_boleto_reconciliation"));
  const claim = await db.rpc("claim_integration_jobs", { p_limit: 4 });
  requireOk(claim);
  const jobs = jobsSchema.parse(claim.data);
  await Promise.all(jobs.map((job) => runJob(db, job)));
  return jobs.length;
}

async function runJob(db: Admin, job: Job) {
  let state: "done" | "pending" | "dead" = "done";
  let errorCode: string | null = null;
  let runAt = new Date().toISOString();
  let attempts = job.attempts;
  try {
    switch (job.kind) {
      case "issue_boleto": await issueBoleto(db, job); break;
      case "sync_boleto": await syncBoleto(db, job, job.target); break;
      case "send_whatsapp": await sendMessage(db, job); break;
      case "webhook_asaas": await processAsaasEvent(db, job); break;
      case "webhook_whatsapp": await processWhatsAppEvent(db, job); break;
    }
  } catch (error) {
    if (error instanceof Defer) {
      state = "pending";
      runAt = error.runAt;
      attempts -= 1;
    } else {
      state = error instanceof Attention || attempts >= 8 ? "dead" : "pending";
      errorCode = error instanceof Attention || error instanceof ProviderError ? error.message : "integration_processing_error";
      const delaySeconds = Math.min(12 * 60 * 60, 60 * 2 ** (attempts - 1)) + Math.floor(Math.random() * 30);
      runAt = new Date(Date.now() + delaySeconds * 1_000).toISOString();
      if (state === "dead") {
        if (job.kind === "issue_boleto") {
          requireOk(await db.from("bank_slips").update({ issue_state: "attention", error_code: errorCode })
            .eq("organization_id", job.organization_id).eq("id", job.target).in("issue_state", ["queued", "submitting"]));
        } else if (job.kind === "send_whatsapp") {
          requireOk(await db.from("whatsapp_messages").update({ status: "attention", error_code: errorCode })
            .eq("organization_id", job.organization_id).eq("id", job.target).in("status", ["sending", "scheduled"]));
        }
      }
    }
  }
  requireOk(await db.from("background_jobs").update({
    state, error_code: errorCode, run_at: runAt, attempts, claim_id: null, lease_until: null,
  }).eq("id", job.id).eq("claim_id", job.claim_id));
}

async function getSlip(db: Admin, organizationId: string, id: string) {
  const result = await db.from("bank_slips").select("*").eq("organization_id", organizationId).eq("id", id).maybeSingle();
  requireOk(result);
  if (!result.data) throw new Attention("boleto_not_found");
  return result.data;
}

async function getReceivable(db: Admin, organizationId: string, receivableId: string) {
  const result = await db.from("receivables").select("customer_id,status,amount_cents,due_date,payment_method,paid_at")
    .eq("organization_id", organizationId).eq("id", receivableId).maybeSingle();
  requireOk(result);
  if (!result.data) throw new Attention("receivable_not_found");
  return result.data;
}

async function getCustomer(db: Admin, organizationId: string, customerId: string) {
  const result = await db.from("customers").select("id,name,document,contact_consent,status,whatsapp")
    .eq("organization_id", organizationId).eq("id", customerId).maybeSingle();
  requireOk(result);
  if (!result.data) throw new Attention("customer_not_found");
  return result.data;
}

async function isActiveOrganization(db: Admin, organizationId: string) {
  const result = await db.from("organizations").select("name").eq("id", organizationId).eq("status", "active").maybeSingle();
  requireOk(result);
  return result.data;
}

async function syncCustomer(db: Admin, api: AsaasApi, organizationId: string, customerId: string) {
  const customer = await getCustomer(db, organizationId, customerId);
  const document = validCpfCnpj(customer.document);
  if (customer.status !== "active" || !document) throw new Attention("asaas_invalid_customer");
  const link = await db.from("asaas_customers").select("*").eq("organization_id", organizationId).eq("customer_id", customerId).maybeSingle();
  requireOk(link);

  // Verify the mirrored CPF/CNPJ when using an existing mapping.
  const existingReference = await api.listCustomers({ externalReference: customerId });
  if (existingReference.data.length > 1 || existingReference.hasMore) throw new Attention("asaas_customer_reference_conflict");
  let remote = existingReference.data[0];
  if (!remote) {
    const existingDocument = await api.listCustomers({ cpfCnpj: document });
    if (existingDocument.data.length > 1 || existingDocument.hasMore) throw new Attention("asaas_customer_document_conflict");
    remote = existingDocument.data[0];
  }
  if (remote && remote.cpfCnpj?.replace(/\D/g, "") !== document) throw new Attention("asaas_customer_document_mismatch");
  if (link.data?.remote_customer_id && link.data.remote_customer_id !== remote?.id) throw new Attention("asaas_customer_link_mismatch");

  if (!remote) {
    // The remote POST is attempted once. A worker crash or timeout can only
    // initiate lookups again until the provider records the same reference.
    const reservation = await db.from("asaas_customers").upsert({
      organization_id: organizationId, customer_id: customerId, submission_started_at: new Date().toISOString(),
    }, { onConflict: "organization_id,customer_id", ignoreDuplicates: true }).select("customer_id").maybeSingle();
    requireOk(reservation);
    if (!reservation.data) throw new ProviderError("asaas_customer", null);
    remote = await api.createCustomer({ name: customer.name, cpfCnpj: document, externalReference: customerId });
  }

  requireOk(await db.from("asaas_customers").upsert({
    organization_id: organizationId, customer_id: customerId, remote_customer_id: remote.id,
  }, { onConflict: "organization_id,customer_id" }));
  return remote.id;
}

async function issueBoleto(db: Admin, job: Job) {
  const [active, connected, slip] = await Promise.all([
    isActiveOrganization(db, job.organization_id), loadIntegration(db, job.organization_id, "asaas", true),
    getSlip(db, job.organization_id, job.target),
  ]);
  if (slip.issue_state === "issued" || slip.issue_state === "cancelled") return;
  if (!active || !connected) throw new Attention("asaas_integration_unavailable");
  const api = asaasApi(connected.environment, connected.secrets.token);
  const receivable = await getReceivable(db, job.organization_id, slip.receivable_id);
  if (receivable.status !== "pending" || receivable.payment_method !== "boleto") {
    requireOk(await db.from("bank_slips").update({ issue_state: "cancelled" }).eq("organization_id", job.organization_id)
      .eq("id", job.target).eq("issue_state", "queued"));
    return;
  }
  if (!receivable.customer_id) throw new Attention("asaas_invalid_customer");

  const existing = await api.findPayment(job.target);
  if (existing.data.length > 1 || existing.hasMore) throw new Attention("asaas_payment_reference_conflict");
  let payment: AsaasPayment;
  if (existing.data[0]) {
    if (!slip.remote_customer_id) throw new Attention("asaas_payment_reference_conflict");
    payment = await api.payment(existing.data[0].id);
  } else {
    if (slip.issue_state !== "queued") throw new ProviderError("asaas_boleto", null);
    if (!connected.enabled) throw new Defer(afterMinutes(30));
    if (receivable.due_date < brCivilTime().date) throw new Attention("asaas_due_date_in_past");
    const remoteCustomer = await syncCustomer(db, api, job.organization_id, receivable.customer_id);
    const reservation = await db.rpc("reserve_boleto_submission", {
      p_organization_id: job.organization_id, p_slip_id: job.target, p_remote_customer: remoteCustomer,
    });
    requireOk(reservation);
    if (!reservation.data) throw new Defer(afterMinutes(5));
    try {
      payment = await api.createPayment({
        customer: remoteCustomer, value: receivable.amount_cents / 100, dueDate: receivable.due_date, externalReference: job.target,
      });
    } catch (error) {
      if (error instanceof ProviderError && error.status && [400, 401, 403, 422].includes(error.status)) {
        requireOk(await db.from("bank_slips").update({ issue_state: "rejected", error_code: error.message })
          .eq("organization_id", job.organization_id).eq("id", job.target).eq("issue_state", "submitting"));
        throw new Attention(error.message);
      }
      throw error;
    }
    if (payment.customer !== remoteCustomer) throw new Attention("asaas_payment_customer_mismatch");
  }
  if (Math.round(payment.value * 100) !== receivable.amount_cents) throw new Attention("asaas_payment_value_mismatch");
  await persistSnapshot(db, api, job.organization_id, job.target, payment, false, new Date().toISOString());
}

async function persistSnapshot(
  db: Admin, api: AsaasApi, organizationId: string, slipId: string,
  payment: AsaasPayment, registrationCancelled: boolean, capturedAt: string,
) {
  if (payment.externalReference !== slipId) throw new Attention("asaas_payment_reference_mismatch");
  const dateTime = (date: string | null | undefined) => date ? date + "T00:00:00-03:00" : null;
  let line: string | null = null;
  if (!payment.deleted && !registrationCancelled && ["PENDING","OVERDUE"].includes(payment.status)) {
    try {
      line = (await api.barcode(payment.id)).identificationField;
    } catch {
      // The official link remains usable while Asaas finishes registering the boleto.
    }
  }
  requireOk(await db.rpc("apply_boleto_snapshot", {
    p_organization_id: organizationId, p_slip_id: slipId, p_supplier_id: payment.id,
    p_customer_id: payment.customer, p_status: payment.status, p_deleted: payment.deleted ?? false,
    p_value_cents: Math.round(payment.value * 100),
    p_net_value_cents: payment.netValue == null ? null : Math.max(0, Math.round(payment.netValue * 100)),
    p_due_date: payment.dueDate, p_paid_at: dateTime(payment.clientPaymentDate || payment.paymentDate),
    p_available_at: payment.status === "RECEIVED" ? dateTime(payment.creditDate) : null,
    p_invoice_url: officialAsaasUrl(payment.invoiceUrl), p_pdf_url: officialAsaasUrl(payment.bankSlipUrl),
    p_line: line, p_installment: payment.installment ?? null, p_captured_at: capturedAt,
    p_registration_cancelled: registrationCancelled,
  }));
}

async function syncBoleto(db: Admin, job: Job, slipId: string, registrationCancelled = false, providerId?: string) {
  const integration = await loadIntegration(db, job.organization_id, "asaas", true);
  if (!integration) throw new Attention("asaas_integration_unavailable");
  const slip = await getSlip(db, job.organization_id, slipId);
  const id = slip.remote_payment_id ?? providerId;
  if (!id || !slip.remote_customer_id) throw new Attention("asaas_payment_unlinked");
  const api = asaasApi(integration.environment, integration.secrets.token);
  const capturedAt = new Date().toISOString();
  const payment = await api.payment(id);
  await persistSnapshot(db, api, job.organization_id, slipId, payment, registrationCancelled, capturedAt);
  return payment;
}

async function getEvent(db: Admin, job: Job, provider: "asaas" | "whatsapp") {
  const result = await db.from("webhook_events").select("data,event_type,processed_at")
    .eq("organization_id", job.organization_id).eq("provider", provider).eq("external_id", job.target).maybeSingle();
  requireOk(result);
  return result.data?.processed_at ? null : result.data;
}

async function markProcessed(db: Admin, job: Job, provider: "asaas" | "whatsapp") {
  requireOk(await db.from("webhook_events").update({ processed_at: new Date().toISOString() })
    .eq("organization_id", job.organization_id).eq("provider", provider).eq("external_id", job.target));
}

async function processAsaasEvent(db: Admin, job: Job) {
  const event = await getEvent(db, job, "asaas");
  if (!event) return;
  const input = z.object({ payment_id: z.string().max(128), reference: z.uuid().nullable() }).parse(event.data);
  const located = await db.from("bank_slips").select("id").eq("organization_id", job.organization_id)
    .eq("remote_payment_id", input.payment_id).maybeSingle();
  requireOk(located);
  if (located.data) {
    await syncBoleto(db, job, located.data.id, event.event_type === "PAYMENT_BANK_SLIP_CANCELLED");
  } else if (input.reference) {
    const owned = await db.from("bank_slips").select("id").eq("organization_id", job.organization_id)
      .eq("id", input.reference).in("issue_state", ["submitting", "attention"]).maybeSingle();
    requireOk(owned);
    if (owned.data) await syncBoleto(db, job, owned.data.id, event.event_type === "PAYMENT_BANK_SLIP_CANCELLED", input.payment_id);
  }
  await markProcessed(db, job, "asaas");
}

async function sendMessage(db: Admin, job: Job) {
  if (process.env.ENABLE_WHATSAPP_SEND !== "true") throw new Defer(afterMinutes(24 * 60));
  const message = await db.from("whatsapp_messages").select("*").eq("organization_id", job.organization_id)
    .eq("id", job.target).maybeSingle();
  requireOk(message);
  if (!message.data) return;
  if (message.data.status === "sending") throw new Attention("whatsapp_submission_uncertain");
  if (message.data.status !== "scheduled") return;
  const nextTime = nextSendTime();
  if (nextTime) throw new Defer(nextTime);

  const step = message.data.step as Step;
  const [organization, integration, rule, slip] = await Promise.all([
    isActiveOrganization(db, job.organization_id),
    loadIntegration(db, job.organization_id, "whatsapp"),
    db.from("automation_rules").select("*").eq("organization_id", job.organization_id).eq("step", step).maybeSingle(),
    getSlip(db, job.organization_id, message.data.bank_slip_id),
  ]);
  requireOk(rule);
  const cancel = async (error: string) => {
    requireOk(await db.from("whatsapp_messages").update({ status: "cancelled", error_code: error })
      .eq("organization_id", job.organization_id).eq("id", job.target).eq("status", "scheduled"));
  };
  if (!organization || !rule.data?.enabled) return cancel("whatsapp_rule_unavailable");
  if (!integration) throw new Defer(afterMinutes(30));
  const receivable = await getReceivable(db, job.organization_id, slip.receivable_id);
  if (!receivable.customer_id) return cancel("whatsapp_customer_missing");

  // Always read the authoritative status immediately before attempting a send.
  const payment = await syncBoleto(db, job, slip.id);
  const [customer, latestSlip] = await Promise.all([
    getCustomer(db, job.organization_id, receivable.customer_id),
    getSlip(db, job.organization_id, slip.id),
  ]);
  if (payment.deleted || !canSend(payment.status, latestSlip.registration_cancelled, step)) return cancel("whatsapp_payment_not_eligible");
  const to = normalizePhone(customer.whatsapp);
  if (!to || !customer.contact_consent || customer.status !== "active") return cancel("whatsapp_no_consent_or_invalid_phone");
  const link = officialAsaasUrl(payment.bankSlipUrl) ?? officialAsaasUrl(payment.invoiceUrl);
  if (step !== "paid" && !link) return cancel("whatsapp_official_link_missing");

  // A message that reached the provider may return a signed delivery event
  // with the opaque callback reference, even if its request timed out.
  const api = whatsappApi(integration.account_id, integration.secrets.token);
  const reserved = await db.rpc("reserve_whatsapp_submission", {
    p_organization_id: job.organization_id, p_message_id: job.target,
  });
  requireOk(reserved);
  if (!reserved.data) {
    if (!await loadIntegration(db, job.organization_id, "whatsapp")) throw new Defer(afterMinutes(30));
    return cancel("whatsapp_message_not_eligible");
  }
  try {
    const sent = await api.sendTemplate({
      to, reference: job.target, templateName: rule.data.template_name, language: rule.data.language_code,
      parameters: templateParameters(step, {
        name: customer.name, store: organization.name, cents: Math.round(payment.value * 100), due: payment.dueDate, link: link ?? "",
      }),
    });
    requireOk(await db.from("whatsapp_messages").update({
      status: "sent", remote_message_id: sent.messages[0].id, sent_at: new Date().toISOString(), error_code: null,
    }).eq("organization_id", job.organization_id).eq("id", job.target).eq("status", "sending"));
  } catch (error) {
    if (error instanceof ProviderError && error.status && [400, 401, 403, 422].includes(error.status)) {
      requireOk(await db.from("whatsapp_messages").update({ status: "failed", error_code: error.message })
        .eq("organization_id", job.organization_id).eq("id", job.target).eq("status", "sending"));
      return;
    }
    throw new Attention("whatsapp_submission_uncertain");
  }
}

async function processWhatsAppEvent(db: Admin, job: Job) {
  const event = await getEvent(db, job, "whatsapp");
  if (!event) return;
  const eventData = z.object({
    message_id: z.string().max(512), status: z.enum(["sent","delivered","read","failed"]),
    reference: z.uuid().nullable(), timestamp: z.string().regex(/^\d{1,12}$/),
  }).parse(event.data);
  const predecessors = {
    sent: ["sending", "attention"],
    delivered: ["sending", "attention", "sent"],
    read: ["sending", "attention", "sent", "delivered"],
    failed: ["sending", "attention", "sent"],
  };
  const update = db.from("whatsapp_messages").update({
    status: eventData.status, remote_message_id: eventData.message_id,
    updated_at: new Date().toISOString(), error_code: eventData.status === "failed" ? "whatsapp_provider_reported_failure" : null,
  }).eq("organization_id", job.organization_id).in("status", predecessors[eventData.status]);
  if (eventData.reference) {
    requireOk(await update.eq("id", eventData.reference).or("remote_message_id.is.null,remote_message_id.eq." + JSON.stringify(eventData.message_id)));
  } else {
    requireOk(await update.eq("remote_message_id", eventData.message_id));
  }
  await markProcessed(db, job, "whatsapp");
}
