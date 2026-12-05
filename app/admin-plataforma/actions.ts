"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdministrator } from "./access";

type Result = { error?: string; notice?: string };

const organizationStatus = z.enum(["active", "suspended", "cancelled"]);
const organizationId = z.guid();
const reason = z.string().trim().min(8).max(300);
const planCode = z.string().trim().regex(/^[a-z][a-z0-9_-]{1,31}$/);

const statusForm = z.object({ organizationId, expected: organizationStatus, status: organizationStatus, reason });
const assignmentForm = z.object({ organizationId, code: planCode, reason });
const planForm = z.object({
  code: planCode,
  name: z.string().trim().min(2).max(80),
  trialDays: z.string().regex(/^\d{1,3}$/).transform(Number).pipe(z.number().int().min(0).max(365)),
  monthlyPrice: z.string().trim().regex(/^(?:\d{1,7}(?:[,.]\d{1,2})?)?$/).transform(value => {
    if (!value) return null;
    const [whole, fraction = ""] = value.split(/[,.]/);
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  }).pipe(z.number().int().min(0).max(100_000_000).nullable()),
  reason,
});

function statusResult(error: { code: string; message: string } | null, notice: string): Result {
  if (error) return { error: error.code === "22023" ? error.message : "Não foi possível concluir a alteração." };
  revalidatePath("/admin-plataforma");
  return { notice };
}

export async function changeOrganizationStatus(_: Result, form: FormData): Promise<Result> {
  const supabase = await requirePlatformAdministrator();
  const input = statusForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Informe um status e uma justificativa de 8 a 300 caracteres." };
  const { organizationId, expected, status, reason } = input.data;
  const { error } = await supabase.rpc("change_platform_organization_status", {
    p_organization_id: organizationId, p_expected_status: expected, p_status: status, p_reason: reason,
  });
  return statusResult(error, "Status atualizado.");
}

export async function managePlan(_: Result, form: FormData): Promise<Result> {
  const supabase = await requirePlatformAdministrator();
  const input = planForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Confira o código, o nome, o período de teste, o valor e a justificativa." };
  const { code, name, trialDays, monthlyPrice, reason } = input.data;
  const { error } = await supabase.rpc("save_platform_plan", {
    p_code: code, p_name: name, p_trial_days: trialDays, p_monthly_price_cents: monthlyPrice, p_reason: reason,
  });
  return statusResult(error, "Plano salvo.");
}

export async function assignOrganizationPlan(_: Result, form: FormData): Promise<Result> {
  const supabase = await requirePlatformAdministrator();
  const input = assignmentForm.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Selecione um plano e informe uma justificativa." };
  const { organizationId, code, reason } = input.data;
  const { error } = await supabase.rpc("assign_platform_plan", {
    p_organization_id: organizationId, p_plan_code: code, p_reason: reason,
  });
  return statusResult(error, "Plano da organização atualizado.");
}
