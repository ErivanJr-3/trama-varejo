"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, getWorkspace } from "@/lib/workspace";
import { createAdminDataClient } from "@/lib/db/client";
import { asaasApi, asaasEnvironment, asaasSecrets } from "@/lib/integrations/asaas";
import { whatsappApi, whatsappSecrets } from "@/lib/integrations/whatsapp";
import { encryptCredentials } from "@/lib/integrations/secrets";
import { ProviderError } from "@/lib/integrations/http";

function finish(result: string) {
  revalidatePath("/integracoes");
  redirect("/integracoes?resultado=" + encodeURIComponent(result));
}

export async function saveAsaas(form: FormData) {
  const { organization, role, user } = await getWorkspace();
  if (!can(role, "integrations:manage")) return finish("permissao");
  if (form.get("organization_id") !== organization.id) return finish("organizacao_alterada");
  const environment = asaasEnvironment.safeParse(form.get("environment"));
  const secrets = asaasSecrets.safeParse({ token: form.get("token"), webhookToken: form.get("webhook_token") });
  if (!environment.success || !secrets.success) return finish("dados");
  if (environment.data === "production" && process.env.ALLOW_ASAAS_PRODUCTION !== "true") return finish("asaas_bloqueado");
  let outcome = "asaas_conectado";
  try {
    const db = createAdminDataClient();
    const encrypted = encryptCredentials(organization.id, "asaas", secrets.data);
    const wallet = await asaasApi(environment.data, secrets.data.token).wallet();
    if (wallet.hasMore) throw new ProviderError("asaas", 409);
    const saved = await db.rpc("save_integration", {
      p_organization_id: organization.id, p_provider: "asaas", p_environment: environment.data,
      p_account_id: wallet.data[0].id, p_configuration: {}, p_encrypted_data: encrypted, p_actor_id: user.id,
    });
    if (saved.error) outcome = "vinculo";
  } catch (error) {
    outcome = error instanceof ProviderError ? "asaas_conexao" : "infraestrutura";
  }
  return finish(outcome);
}

export async function saveWhatsApp(form: FormData) {
  const { organization, role, user } = await getWorkspace();
  if (!can(role, "integrations:manage")) return finish("permissao");
  if (form.get("organization_id") !== organization.id) return finish("organizacao_alterada");
  const phoneId = z.string().regex(/^\d{5,32}$/).safeParse(form.get("phone_number_id"));
  const businessId = z.string().regex(/^\d{5,32}$/).safeParse(form.get("business_id"));
  const secrets = whatsappSecrets.safeParse({ token: form.get("token"), appSecret: form.get("app_secret"), verifyToken: form.get("verify_token") });
  if (!phoneId.success || !businessId.success || !secrets.success) return finish("dados");
  let outcome = "whatsapp_conectado";
  try {
    const db = createAdminDataClient();
    const encrypted = encryptCredentials(organization.id, "whatsapp", secrets.data);
    const number = await whatsappApi(phoneId.data, secrets.data.token).info();
    if (number.id !== phoneId.data) throw new Error("whatsapp_number_mismatch");
    const saved = await db.rpc("save_integration", {
      p_organization_id: organization.id, p_provider: "whatsapp", p_environment: "cloud",
      p_account_id: phoneId.data, p_configuration: { business_id: businessId.data, number: number.display_phone_number },
      p_encrypted_data: encrypted, p_actor_id: user.id,
    });
    if (saved.error) outcome = "vinculo";
  } catch (error) {
    outcome = error instanceof ProviderError ? "whatsapp_conexao" : "infraestrutura";
  }
  return finish(outcome);
}

export async function queueBoleto(form: FormData) {
  const { organization, role, user } = await getWorkspace();
  if (!can(role, "finance:manage")) return finish("permissao");
  if (form.get("organization_id") !== organization.id) return finish("organizacao_alterada");
  const receivable = z.guid().safeParse(form.get("receivable_id"));
  if (!receivable.success) return finish("dados");
  let outcome = "emissao_agendada";
  try {
    const result = await createAdminDataClient().rpc("enqueue_boleto", {
      p_organization_id: organization.id, p_receivable_id: receivable.data, p_actor_id: user.id,
    });
    if (result.error) outcome = "emissao_indisponivel";
  } catch {
    outcome = "infraestrutura";
  }
  return finish(outcome);
}

export async function reconcileBoleto(form: FormData) {
  const { organization, role, user } = await getWorkspace();
  if (!can(role, "finance:manage")) return finish("permissao");
  if (form.get("organization_id") !== organization.id) return finish("organizacao_alterada");
  const id = z.guid().safeParse(form.get("bank_slip_id"));
  if (!id.success) return finish("dados");
  let outcome = "sincronizacao_agendada";
  try {
    const scheduled = await createAdminDataClient().rpc("schedule_boleto_reconciliation", {
      p_organization_id: organization.id, p_slip_id: id.data, p_actor_id: user.id,
    });
    if (scheduled.error) outcome = "emissao_indisponivel";
  } catch {
    outcome = "infraestrutura";
  }
  return finish(outcome);
}

export async function setIntegrationEnabled(form: FormData) {
  const { organization, role, user } = await getWorkspace();
  if (!can(role, "integrations:manage")) return finish("permissao");
  if (form.get("organization_id") !== organization.id) return finish("organizacao_alterada");
  const provider = z.enum(["asaas", "whatsapp"]).safeParse(form.get("provider"));
  const enabled = z.enum(["true", "false"]).safeParse(form.get("enabled"));
  if (!provider.success || !enabled.success) return finish("dados");
  let outcome = enabled.data === "true" ? "integracao_retomada" : "integracao_pausada";
  try {
    const result = await createAdminDataClient().rpc("set_integration_enabled", {
      p_organization_id: organization.id, p_provider: provider.data,
      p_enabled: enabled.data === "true", p_actor_id: user.id,
    });
    if (result.error) outcome = "infraestrutura";
  } catch {
    outcome = "infraestrutura";
  }
  return finish(outcome);
}
