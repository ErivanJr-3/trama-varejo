import "server-only";
import { createAdminDataClient } from "@/lib/db/client";
import { asaasEnvironment, asaasSecrets } from "./asaas";
import { decryptCredentials } from "./secrets";
import { whatsappSecrets } from "./whatsapp";

export type Admin = ReturnType<typeof createAdminDataClient>;
export type Provider = "asaas" | "whatsapp";

export async function loadIntegration(db: Admin, organizationId: string, provider: "asaas", includePaused?: boolean) : Promise<{
  environment: ReturnType<typeof asaasEnvironment.parse>; account_id: string; enabled: boolean; secrets: ReturnType<typeof asaasSecrets.parse>;
} | null>;
export async function loadIntegration(db: Admin, organizationId: string, provider: "whatsapp", includePaused?: boolean) : Promise<{
  environment: "cloud"; account_id: string; enabled: boolean; secrets: ReturnType<typeof whatsappSecrets.parse>;
} | null>;
export async function loadIntegration(db: Admin, organizationId: string, provider: Provider, includePaused = false) {
  const [settings, credential] = await Promise.all([
    db.from("integration_settings").select("environment,account_id,enabled").eq("organization_id", organizationId).eq("provider", provider).maybeSingle(),
    db.from("integration_credentials").select("encrypted_data").eq("organization_id", organizationId).eq("provider", provider).maybeSingle(),
  ]);
  if (settings.error || credential.error) throw new Error("integration_store_unavailable");
  if (!settings.data || !credential.data || (!includePaused && !settings.data.enabled)) return null;
  const unpacked = decryptCredentials(organizationId, provider, credential.data.encrypted_data);
  return {
    environment: provider === "asaas" ? asaasEnvironment.parse(settings.data.environment) : "cloud" as const,
    account_id: settings.data.account_id,
    enabled: settings.data.enabled as boolean,
    secrets: (provider === "asaas" ? asaasSecrets : whatsappSecrets).parse(unpacked),
  };
}

export function requireOk(result: { error: unknown }) {
  if (result.error) throw new Error("integration_store_unavailable");
}
