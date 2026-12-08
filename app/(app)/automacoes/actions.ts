"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, getWorkspace } from "@/lib/workspace";
import { createAdminDataClient } from "@/lib/db/client";
import { automationSteps } from "@/lib/integrations/domain";

function finish(result: string) {
  revalidatePath("/automacoes");
  redirect("/automacoes?resultado=" + encodeURIComponent(result));
}

export async function saveRule(form: FormData) {
  const { role, organization, user } = await getWorkspace();
  if (!can(role, "integrations:manage")) return finish("permissao");
  if (form.get("organization_id") !== organization.id) return finish("organizacao_alterada");
  const input = z.object({
    step: z.enum(Object.keys(automationSteps) as [keyof typeof automationSteps, ...(keyof typeof automationSteps)[]]),
    template_name: z.string().trim().regex(/^[a-z0-9_]{1,128}$/),
    language_code: z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) return finish("dados");
  let outcome = "regra_salva";
  try {
    const result = await createAdminDataClient().rpc("set_automation_rule", {
      p_organization_id: organization.id, p_step: input.data.step, p_template_name: input.data.template_name,
      p_language_code: input.data.language_code, p_enabled: form.get("enabled") === "on", p_actor_id: user.id,
    });
    if (result.error) outcome = "indisponivel";
  } catch {
    outcome = "indisponivel";
  }
  return finish(outcome);
}

export async function cancelMessage(form: FormData) {
  const { role, organization, user } = await getWorkspace();
  if (!can(role, "finance:manage")) return finish("permissao");
  if (form.get("organization_id") !== organization.id) return finish("organizacao_alterada");
  const id = z.guid().safeParse(form.get("id"));
  if (!id.success) return finish("dados");
  let outcome = "mensagem_cancelada";
  try {
    const result = await createAdminDataClient().rpc("cancel_automation_message", {
      p_organization_id: organization.id, p_message_id: id.data, p_actor_id: user.id,
    });
    if (result.error) outcome = "indisponivel";
  } catch {
    outcome = "indisponivel";
  }
  return finish(outcome);
}
