"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { toDataURL } from "qrcode";
import { z } from "zod";
import { appOrigin, emailSchema, otpSchema, uuidSchema } from "@/lib/auth-flow";
import { allowAuthAttempt, getAuth } from "@/lib/auth";
import { authMailConfigured, sendAuthMail } from "@/lib/auth-mail";
import { getWorkspace, requirePermission } from "@/lib/workspace";

export type SettingsResult = {
  error?: string;
  notice?: string;
  invitation?: string;
  enrollment?: { qrCode: string; secret: string; backupCodes: string[] };
};

const assignableRoles = z.enum(["manager", "finance", "seller", "stock"]);
const membershipStatuses = z.enum(["active", "inactive"]);

export async function updateProfile(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  await getWorkspace();
  const name = z.string().trim().min(2).max(100).safeParse(form.get("name"));
  if (!name.success) return { error: "Informe um nome entre 2 e 100 caracteres." };

  try {
    await getAuth().api.updateUser({ headers: await headers(), body: { name: name.data } });
  } catch {
    return { error: "Não foi possível salvar seu nome." };
  }
  revalidatePath("/", "layout");
  return { notice: "Perfil atualizado." };
}

export async function updateOrganization(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { db, organization } = await requirePermission("team");
  const parsed = z.object({
    name: z.string().trim().min(2).max(120),
    accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  }).safeParse({ name: form.get("name"), accentColor: form.get("accentColor") });
  if (!parsed.success) return { error: "Informe um nome entre 2 e 120 caracteres e uma cor válida." };

  const { error } = await db.rpc("update_organization_settings", {
    p_organization_id: organization.id,
    p_name: parsed.data.name,
    p_accent_color: parsed.data.accentColor,
  });
  if (error) return { error: "Não foi possível salvar os dados da loja." };
  revalidatePath("/", "layout");
  return { notice: "Dados da loja atualizados." };
}

export async function updateMember(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { db, organization } = await requirePermission("team");
  const parsed = z.object({ userId: uuidSchema, role: assignableRoles, status: membershipStatuses }).safeParse({
    userId: form.get("userId"),
    role: form.get("role"),
    status: form.get("status"),
  });
  if (!parsed.success) return { error: "Confira a função e o acesso selecionados." };

  const { error } = await db.rpc("update_organization_member", {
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
  const { db, organization } = await requirePermission("team");
  const parsed = z.object({ email: emailSchema, role: assignableRoles }).safeParse({ email: form.get("email"), role: form.get("role") });
  if (!parsed.success) return { error: "Informe um e-mail válido e selecione a função." };

  const token = randomUUID();
  const url = new URL("/convite", appOrigin());
  url.searchParams.set("token", token);
  const { error } = await db.rpc("create_organization_invitation", {
    p_organization_id: organization.id,
    p_email: parsed.data.email,
    p_role: parsed.data.role,
    p_token: token,
  });
  if (error?.code === "23505") return { error: "Este endereço já faz parte da equipe. Ajuste o acesso na lista de membros." };
  if (error) return { error: "Não foi possível criar o convite." };

  revalidatePath("/configuracoes/equipe");
  if (!authMailConfigured()) {
    return { notice: "Convite criado. Envie o link para o endereço convidado.", invitation: url.href };
  }
  try {
    await sendAuthMail(
      parsed.data.email, "Convite de equipe na Trama",
      `Você recebeu um convite para a equipe de ${organization.name} na Trama. Use este link em até 48 horas: ${url}`,
    );
    return { notice: "Convite enviado.", invitation: url.href };
  } catch {
    return { notice: "O envio por e-mail falhou. Compartilhe o link diretamente com a pessoa convidada.", invitation: url.href };
  }
}

export async function revokeInvitation(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { db, organization } = await requirePermission("team");
  const id = uuidSchema.safeParse(form.get("id"));
  if (!id.success) return { error: "Convite inválido." };
  const { error } = await db.rpc("revoke_organization_invitation", { p_organization_id: organization.id, p_invitation_id: id.data });
  if (error) return { error: "Não foi possível revogar o convite." };
  revalidatePath("/configuracoes/equipe");
  return { notice: "Convite revogado." };
}

const currentPassword = z.string().min(1).max(128);

export async function startMfaEnrollment(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { user } = await getWorkspace();
  if (user.twoFactorEnabled) return { error: "A autenticação em duas etapas já está ativa." };
  const password = currentPassword.safeParse(form.get("password"));
  if (!password.success) return { error: "Informe sua senha atual." };
  try {
    const requestHeaders = await headers();
    if (!await allowAuthAttempt(requestHeaders, "mfa-config", user.id)) return { error: "Muitas tentativas. Aguarde alguns instantes." };
    const enrolled = await getAuth().api.enableTwoFactor({
      headers: requestHeaders,
      body: { password: password.data, method: "totp" },
    });
    if (!("totpURI" in enrolled) || typeof enrolled.totpURI !== "string") throw new Error("Autenticador indisponível.");
    const secret = new URL(enrolled.totpURI).searchParams.get("secret");
    if (!secret) throw new Error("Chave do autenticador indisponível.");
    return {
      enrollment: { qrCode: await toDataURL(enrolled.totpURI, { width: 170 }), secret, backupCodes: enrolled.backupCodes },
    };
  } catch {
    return { error: "Não foi possível iniciar a configuração. Confira sua senha." };
  }
}

export async function verifyEnrollment(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { user } = await getWorkspace();
  const code = otpSchema.safeParse(form.get("code"));
  if (!code.success) return { error: "Informe os seis dígitos do seu aplicativo." };
  try {
    const requestHeaders = await headers();
    if (!await allowAuthAttempt(requestHeaders, "mfa-config", user.id)) return { error: "Muitas tentativas. Aguarde alguns instantes." };
    await getAuth().api.verifyTOTP({ headers: requestHeaders, body: { code: code.data } });
  } catch {
    return { error: "O código expirou ou está incorreto. Use o código atual do aplicativo." };
  }
  revalidatePath("/configuracoes/seguranca");
  return { notice: "Autenticação em duas etapas ativada." };
}

export async function disconnectOtherSessions(): Promise<SettingsResult> {
  await getWorkspace();
  try {
    await getAuth().api.revokeOtherSessions({ headers: await headers() });
  } catch {
    return { error: "Não foi possível encerrar as demais sessões." };
  }
  revalidatePath("/configuracoes/seguranca");
  return { notice: "Demais sessões encerradas." };
}

export async function removeMfa(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { user } = await getWorkspace();
  if (!user.twoFactorEnabled) return { error: "Autenticador indisponível." };
  const input = z.object({ code: otpSchema, password: currentPassword }).safeParse({
    code: form.get("code"), password: form.get("password"),
  });
  if (!input.success) return { error: "Informe sua senha atual e os seis dígitos do autenticador." };
  try {
    const requestHeaders = await headers();
    if (!await allowAuthAttempt(requestHeaders, "mfa-config", user.id)) return { error: "Muitas tentativas. Aguarde alguns instantes." };
    await getAuth().api.verifyTOTP({ headers: requestHeaders, body: { code: input.data.code } });
    await getAuth().api.disableTwoFactor({ headers: requestHeaders, body: { password: input.data.password } });
  } catch {
    return { error: "Não foi possível remover o autenticador. Confira sua senha e o código atual." };
  }
  revalidatePath("/configuracoes/seguranca");
  return { notice: "Autenticador removido." };
}
