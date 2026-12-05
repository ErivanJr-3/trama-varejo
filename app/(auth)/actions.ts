"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  authDestination,
  callbackUrl,
  demoAvailable,
  destinationPath,
  emailSchema,
  hasRecoverySession,
  invitationToken,
  otpSchema,
  passwordSchema,
  recoveryCookie,
  uuidSchema,
  verificationPath,
} from "@/lib/auth-flow";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getIdentity, getMemberships, requireIdentity, workspaceCookie } from "@/lib/workspace";

export type AuthResult = { error?: string; notice?: string };

const credentialsSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
const setupError = { error: "O acesso precisa da configuração do Supabase Auth." };

async function rememberOrganization(organizationId: string) {
  (await cookies()).set(workspaceCookie, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60,
  });
}

export async function signIn(_: AuthResult, form: FormData): Promise<AuthResult> {
  if (!getSupabaseConfig()) return setupError;
  const credentials = credentialsSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!credentials.success) return { error: "Informe um e-mail e uma senha válidos." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(credentials.data);
  if (error) {
    if (error.status === 429) return { error: "Muitas tentativas. Aguarde alguns instantes para tentar novamente." };
    return { error: "Confira suas credenciais e a confirmação do seu e-mail." };
  }

  const invite = invitationToken(form.get("convite"));
  redirect(destinationPath(invite ? "convite" : "painel", invite));
}

export async function signInDemo() {
  if (!demoAvailable() || !getSupabaseConfig()) redirect("/entrar");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: process.env.TRAMA_DEMO_EMAIL!,
    password: process.env.TRAMA_DEMO_PASSWORD!,
  });
  redirect(error ? "/entrar?aviso=demo" : "/dashboard");
}

export async function signUp(_: AuthResult, form: FormData): Promise<AuthResult> {
  if (!getSupabaseConfig()) return setupError;
  const schema = z.object({ name: z.string().trim().min(2).max(100), email: emailSchema, password: passwordSchema });
  const parsed = schema.safeParse({ name: form.get("name"), email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Confira o nome, o e-mail e a senha de pelo menos 12 caracteres." };
  if (parsed.data.password !== form.get("confirmation")) return { error: "As senhas precisam ser iguais." };

  const invite = invitationToken(form.get("convite"));
  const destination = invite ? "convite" : "painel";
  const supabase = await createClient();
  const { error, data } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { display_name: parsed.data.name }, emailRedirectTo: callbackUrl(destination, invite) },
  });

  if (error?.status === 429) return { error: "Aguarde alguns instantes antes de solicitar outro e-mail." };
  if (error && !["user_already_exists", "email_exists"].includes(error.code ?? "")) {
    return { error: "Não foi possível criar a conta. Verifique os dados informados e tente novamente." };
  }
  if (data.session) redirect(destinationPath(destination, invite));

  return { notice: "Confira sua caixa de entrada para confirmar o e-mail e continuar." };
}

export async function sendRecovery(_: AuthResult, form: FormData): Promise<AuthResult> {
  if (!getSupabaseConfig()) return setupError;
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { error: "Informe um endereço de e-mail válido." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: callbackUrl("redefinir") });
  if (error && error.status !== 429) return { error: "Não foi possível solicitar a recuperação neste momento." };

  return { notice: "Se o e-mail estiver cadastrado, você receberá um link de recuperação." };
}

export async function resetPassword(_: AuthResult, form: FormData): Promise<AuthResult> {
  const current = await getIdentity();
  if (!current || !await hasRecoverySession(current.supabase)) return { error: "Solicite um novo link de redefinição de senha." };
  if (current.needsMfa) redirect(verificationPath("redefinir"));

  const password = passwordSchema.safeParse(form.get("password"));
  if (!password.success) return { error: "Escolha uma senha de pelo menos 12 caracteres." };
  if (password.data !== form.get("confirmation")) return { error: "As senhas precisam ser iguais." };

  const { error } = await current.supabase.auth.updateUser({ password: password.data });
  if (error) return { error: "Não foi possível redefinir a senha. Use uma senha diferente da atual e um link recente." };

  (await cookies()).delete(recoveryCookie);
  const revoked = await current.supabase.auth.signOut({ scope: "global" });
  if (revoked.error) return { notice: "Senha atualizada. Encerre a sessão e entre com a nova senha." };
  redirect("/entrar?aviso=senha");
}

export async function signOut() {
  if (getSupabaseConfig()) {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      const store = await cookies();
      for (const { name } of store.getAll()) {
        if (name.startsWith("sb-") && name.includes("-auth-token")) store.delete(name);
      }
    }
  }
  (await cookies()).delete(workspaceCookie);
  redirect("/entrar");
}

export async function verifyMfa(_: AuthResult, form: FormData): Promise<AuthResult> {
  const current = await getIdentity();
  if (!current) redirect("/entrar");
  const invite = invitationToken(form.get("convite"));
  const destination = authDestination(form.get("destino"), invite);
  if (!current.needsMfa) redirect(destinationPath(destination, invite));

  const code = otpSchema.safeParse(form.get("code"));
  if (!code.success) return { error: "Informe os seis dígitos do aplicativo autenticador." };
  const factors = await current.supabase.auth.mfa.listFactors();
  const factor = factors.data?.totp.find(({ status }) => status === "verified");
  if (!factor) return { error: "Não foi possível carregar seu autenticador." };

  const { error } = await current.supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.data });
  if (error) return { error: "O código expirou ou está incorreto. Use o código atual do aplicativo." };
  redirect(destinationPath(destination, invite));
}

export async function registerOrganization(_: AuthResult, form: FormData): Promise<AuthResult> {
  const { supabase } = await requireIdentity();
  const parsed = z.string().trim().min(2).max(120).safeParse(form.get("name"));
  if (!parsed.success) return { error: "Informe um nome de loja entre 2 e 120 caracteres." };

  const { data, error } = await supabase.rpc("create_organization", { p_name: parsed.data });
  if (error || typeof data !== "string") return { error: "Não foi possível criar a loja neste momento." };

  await rememberOrganization(data);
  redirect("/dashboard");
}

export async function switchOrganization(form: FormData) {
  const requestedId = uuidSchema.safeParse(form.get("organization_id"));
  if (!requestedId.success) redirect("/dashboard");
  const memberships = await getMemberships();
  const available = memberships.some(({ organization, status }) => organization.id === requestedId.data && organization.status === "active" && status === "active");
  if (available) await rememberOrganization(requestedId.data);
  redirect("/dashboard");
}

export async function acceptInvitation(_: AuthResult, form: FormData): Promise<AuthResult> {
  const token = invitationToken(form.get("token"));
  if (!token) return { error: "Este link de convite é inválido." };
  const current = await getIdentity();
  if (!current) redirect(`/entrar?convite=${encodeURIComponent(token)}`);
  if (current.needsMfa) redirect(verificationPath("convite", token));

  const { data, error } = await current.supabase.rpc("accept_organization_invitation", { p_token: token });
  if (error || typeof data !== "string") return { error: "Convite indisponível. Use o e-mail convidado ou solicite um novo link." };

  await rememberOrganization(data);
  redirect("/dashboard");
}
