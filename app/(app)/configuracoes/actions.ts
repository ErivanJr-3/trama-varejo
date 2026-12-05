"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { appOrigin, emailSchema, otpSchema, uuidSchema } from "@/lib/auth-flow";
import { getWorkspace, requirePermission } from "@/lib/workspace";

export type SettingsResult = {
  error?: string;
  notice?: string;
  invitation?: string;
  enrollment?: { factorId: string; qrCode: string; secret: string };
};

const assignableRoles = z.enum(["manager", "finance", "seller", "stock"]);
const membershipStatuses = z.enum(["active", "inactive"]);

export async function updateProfile(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { supabase } = await getWorkspace();
  const name = z.string().trim().min(2).max(100).safeParse(form.get("name"));
  if (!name.success) return { error: "Informe um nome entre 2 e 100 caracteres." };

  const { error } = await supabase.auth.updateUser({ data: { display_name: name.data } });
  if (error) return { error: "Não foi possível salvar seu nome." };
  revalidatePath("/", "layout");
  return { notice: "Perfil atualizado." };
}

export async function updateOrganization(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { supabase, organization } = await requirePermission("team");
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  }).safeParse({ name: form.get("name"), accentColor: form.get("accentColor") });
  if (!parsed.success) return { error: "Informe um nome entre 2 e 120 caracteres e uma cor válida." };

  const { error } = await supabase.rpc("update_organization_settings", {
    p_organization_id: organization.id,
    p_name: parsed.data.name,
    p_accent_color: parsed.data.accentColor,
  });
  if (error) return { error: "Não foi possível salvar os dados da loja." };
  revalidatePath("/", "layout");
  return { notice: "Dados da loja atualizados." };
}

export async function updateMember(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { supabase, organization } = await requirePermission("team");
  const parsed = z.object({ userId: uuidSchema, role: assignableRoles, status: membershipStatuses }).safeParse({
    userId: form.get("userId"),
    role: form.get("role"),
    status: form.get("status"),
  });
  if (!parsed.success) return { error: "Confira a função e o acesso selecionados." };

  const { error } = await supabase.rpc("update_organization_member", {
    p_organization_id: organization.id,
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role,
    p_status: parsed.data.status,
  });
  if (error) return { error: "Não foi possível atualizar o membro." };
  revalidatePath("/configuracoes/equipe");
  return { notice: "Acesso atualizado." };
}

export async function createInvitation(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { supabase, organization } = await requirePermission("team");
  const parsed = z.object({ email: emailSchema, role: assignableRoles }).safeParse({ email: form.get("email"), role: form.get("role") });
  if (!parsed.success) return { error: "Informe um e-mail válido e selecione a função." };

  const token = randomUUID();
  const url = new URL("/convite", appOrigin());
  url.searchParams.set("token", token);
  const { error } = await supabase.rpc("create_organization_invitation", {
    p_organization_id: organization.id,
    p_email: parsed.data.email,
    p_role: parsed.data.role,
    p_token: token,
  });
  if (error?.code === "23505") return { error: "Este endereço já faz parte da equipe. Ajuste o acesso na lista de membros." };
  if (error) return { error: "Não foi possível criar o convite." };

  revalidatePath("/configuracoes/equipe");
  const resend = process.env.RESEND_API_KEY;
  const sender = process.env.INVITATION_FROM_EMAIL;
  if (!resend || !sender) {
    return { notice: "Convite criado. Envie o link para o endereço convidado.", invitation: url.toString() };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resend}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: sender,
        to: [parsed.data.email],
        subject: "Convite de equipe na Trama",
        text: `Você recebeu um convite para a equipe de ${organization.name} na Trama. Use este link em até 48 horas: ${url}`,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return { notice: "Convite enviado." };
  } catch {
    // O convite persistido continua utilizável se o e-mail falhar.
  }

  return { notice: "O envio por e-mail falhou. Compartilhe o link diretamente com a pessoa convidada.", invitation: url.toString() };
}

export async function revokeInvitation(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { supabase, organization } = await requirePermission("team");
  const id = uuidSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Convite inválido." };
  const { error } = await supabase.rpc("revoke_organization_invitation", { p_organization_id: organization.id, p_invitation_id: id.data });
  if (error) return { error: "Não foi possível revogar o convite." };
  revalidatePath("/configuracoes/equipe");
  return { notice: "Convite revogado." };
}

export async function startMfaEnrollment(): Promise<SettingsResult> {
  const { supabase } = await getWorkspace();
  const listed = await supabase.auth.mfa.listFactors();
  if (listed.error) return { error: "Não foi possível consultar os autenticadores." };
  if (listed.data.totp.length) return { error: "A autenticação em duas etapas já está ativa." };

  for (const factor of listed.data.all.filter(({ status, factor_type }) => status === "unverified" && factor_type === "totp")) {
    const cleanup = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (cleanup.error) return { error: "Não foi possível encerrar o cadastro anterior do autenticador." };
  }
  const { error, data } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Trama", issuer: "Trama" });
  if (error) return { error: "Não foi possível iniciar o cadastro do autenticador." };

  const qrSvg = data.totp.qr_code.replace(/^data:image\/svg\+xml;utf-8,/, "").trim();
  const qrCode = "data:image/svg+xml;base64," + Buffer.from(qrSvg).toString("base64");
  return { enrollment: { factorId: data.id, qrCode, secret: data.totp.secret } };
}

export async function verifyEnrollment(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { supabase } = await getWorkspace();
  const input = z.object({ code: otpSchema, factorId: uuidSchema }).safeParse({ code: form.get("code"), factorId: form.get("factorId") });
  if (!input.success) return { error: "Informe os seis dígitos do seu aplicativo." };
  const { error } = await supabase.auth.mfa.challengeAndVerify(input.data);
  if (error) return { error: "O código expirou ou está incorreto. Use o código atual do aplicativo." };
  revalidatePath("/configuracoes/seguranca");
  return { notice: "Autenticação em duas etapas ativada." };
}

export async function disconnectOtherSessions(): Promise<SettingsResult> {
  const { supabase } = await getWorkspace();
  const { error } = await supabase.auth.signOut({ scope: "others" });
  if (error) return { error: "Não foi possível encerrar as demais sessões." };
  revalidatePath("/configuracoes/seguranca");
  return { notice: "Demais sessões encerradas." };
}

export async function removeMfa(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { supabase } = await getWorkspace();
  const input = z.object({ code: otpSchema, factorId: uuidSchema }).safeParse({ code: form.get("code"), factorId: form.get("factorId") });
  if (!input.success) return { error: "Informe os seis dígitos do seu aplicativo." };

  const listed = await supabase.auth.mfa.listFactors();
  const active = listed.data?.totp.some(({ id, status }) => id === input.data.factorId && status === "verified");
  if (!active) return { error: "Autenticador indisponível." };

  const verified = await supabase.auth.mfa.challengeAndVerify(input.data);
  if (verified.error) return { error: "Use o código atual do seu autenticador." };
  const removed = await supabase.auth.mfa.unenroll({ factorId: input.data.factorId });
  if (removed.error) return { error: "Não foi possível remover o autenticador." };

  await supabase.auth.refreshSession();
  revalidatePath("/configuracoes/seguranca");
  return { notice: "Autenticador removido." };
}
