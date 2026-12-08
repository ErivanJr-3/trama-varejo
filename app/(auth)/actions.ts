"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { allowAuthAttempt, authConfigured, getAuth, isRateLimitError } from "@/lib/auth";
import {
  appOrigin,
  backupCodeSchema,
  demoAvailable,
  destinationPath,
  emailSchema,
  invitationToken,
  mfaPendingCookie,
  otpSchema,
  passwordSchema,
  resetTokenSchema,
  uuidSchema,
  verificationPath,
  withInvitation,
} from "@/lib/auth-flow";
import { authMailConfigured } from "@/lib/auth-mail";
import { getIdentity, getMemberships, requireIdentity, workspaceCookie } from "@/lib/workspace";

export type AuthResult = { error?: string; notice?: string };

const credentialsSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
const setupError = { error: "A autenticação da Trama precisa ser configurada." };
const mailSetupError = { error: "O envio de e-mail ainda está indisponível." };
const rateLimitError = { error: "Muitas tentativas. Aguarde alguns instantes para tentar novamente." };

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
  if (!authConfigured()) return setupError;
  const credentials = credentialsSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!credentials.success) return { error: "Informe um e-mail e uma senha válidos." };
  const invite = invitationToken(form.get("convite"));
  const requestHeaders = await headers();
  let requiresMfa = false;

  try {
    if (!await allowAuthAttempt(requestHeaders, "login", credentials.data.email)) return rateLimitError;
    const result = await getAuth().api.signInEmail({
      headers: requestHeaders,
      body: {
        ...credentials.data,
        callbackURL: new URL(withInvitation("/auth/confirm", invite), appOrigin()).href,
      },
    });
    requiresMfa = "twoFactorRedirect" in result && result.twoFactorRedirect === true;
  } catch (error) {
    if (isRateLimitError(error)) return rateLimitError;
    return { error: "Confira suas credenciais e a confirmação do seu e-mail." };
  }

  const cookieStore = await cookies();
  if (requiresMfa) {
    cookieStore.set(mfaPendingCookie, "1", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 300,
    });
    redirect(verificationPath(invite));
  }
  cookieStore.delete(mfaPendingCookie);
  redirect(destinationPath(invite));
}

export async function signInDemo() {
  if (!demoAvailable() || !authConfigured()) redirect("/entrar");
  try {
    const result = await getAuth().api.signInEmail({
      headers: await headers(),
      body: { email: process.env.TRAMA_DEMO_EMAIL!, password: process.env.TRAMA_DEMO_PASSWORD! },
    });
    if ("twoFactorRedirect" in result && result.twoFactorRedirect === true) throw new Error("Demonstração indisponível.");
  } catch {
    redirect("/entrar?aviso=demo");
  }
  redirect("/dashboard");
}

export async function signUp(_: AuthResult, form: FormData): Promise<AuthResult> {
  if (!authConfigured()) return setupError;
  if (!authMailConfigured()) return mailSetupError;
  const schema = z.object({ name: z.string().trim().min(2).max(100), email: emailSchema, password: passwordSchema });
  const parsed = schema.safeParse({ name: form.get("name"), email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Confira o nome, o e-mail e a senha de pelo menos 12 caracteres." };
  if (parsed.data.password !== form.get("confirmation")) return { error: "As senhas precisam ser iguais." };

  const invite = invitationToken(form.get("convite"));
  const requestHeaders = await headers();
  try {
    if (!await allowAuthAttempt(requestHeaders, "cadastro", parsed.data.email)) return rateLimitError;
    await getAuth().api.signUpEmail({
      headers: requestHeaders,
      body: {
        ...parsed.data,
        callbackURL: new URL(withInvitation("/auth/confirm", invite), appOrigin()).href,
      },
    });
  } catch (error) {
    if (isRateLimitError(error)) return rateLimitError;
    return { error: "Não foi possível criar a conta. Verifique os dados informados e tente novamente." };
  }

  return { notice: "Confira sua caixa de entrada para confirmar o e-mail e continuar." };
}

export async function sendRecovery(_: AuthResult, form: FormData): Promise<AuthResult> {
  if (!authConfigured()) return setupError;
  if (!authMailConfigured()) return mailSetupError;
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return { error: "Informe um endereço de e-mail válido." };
  const requestHeaders = await headers();

  try {
    if (await allowAuthAttempt(requestHeaders, "recuperar", email.data)) {
      await getAuth().api.requestPasswordReset({
        headers: requestHeaders,
        body: { email: email.data, redirectTo: new URL("/redefinir", appOrigin()).href },
      });
    }
  } catch {
    // A resposta é a mesma para endereços cadastrados ou desconhecidos.
  }

  return { notice: "Se o e-mail estiver cadastrado, você receberá um link de recuperação." };
}

export async function resetPassword(_: AuthResult, form: FormData): Promise<AuthResult> {
  if (!authConfigured()) return setupError;
  const token = resetTokenSchema.safeParse(form.get("token"));
  if (!token.success) return { error: "Solicite um novo link de redefinição de senha." };
  const password = passwordSchema.safeParse(form.get("password"));
  if (!password.success) return { error: "Escolha uma senha de pelo menos 12 caracteres." };
  if (password.data !== form.get("confirmation")) return { error: "As senhas precisam ser iguais." };

  try {
    await getAuth().api.resetPassword({
      headers: await headers(),
      body: { token: token.data, newPassword: password.data },
    });
  } catch (error) {
    if (isRateLimitError(error)) return rateLimitError;
    return { error: "Este link já foi usado ou expirou. Solicite um novo link." };
  }
  const cookieStore = await cookies();
  cookieStore.delete(mfaPendingCookie);
  cookieStore.delete(workspaceCookie);
  redirect("/entrar?aviso=senha");
}

export async function signOut() {
  if (authConfigured()) {
    await getAuth().api.signOut({ headers: await headers() });
  }
  const cookieStore = await cookies();
  cookieStore.delete(workspaceCookie);
  cookieStore.delete(mfaPendingCookie);
  redirect("/entrar");
}

export async function verifyMfa(_: AuthResult, form: FormData): Promise<AuthResult> {
  if (!authConfigured()) return setupError;
  const invite = invitationToken(form.get("convite"));
  const cookieStore = await cookies();
  const current = await getIdentity();
  if (!current?.needsMfa && !cookieStore.has(mfaPendingCookie)) redirect(destinationPath(invite));
  const backup = form.get("method") === "backup";
  const code = (backup ? backupCodeSchema : otpSchema).safeParse(form.get("code"));
  if (!code.success) return { error: backup ? "Confira seu código de recuperação." : "Informe os seis dígitos do aplicativo autenticador." };

  try {
    const requestHeaders = await headers();
    const throttleSubject = current?.session.id ?? cookieStore.get("trama.two_factor")?.value ?? cookieStore.get("__Secure-trama.two_factor")?.value;
    if (!await allowAuthAttempt(requestHeaders, "mfa", throttleSubject)) return rateLimitError;
    if (backup) {
      await getAuth().api.verifyBackupCode({ headers: requestHeaders, body: { code: code.data } });
    } else {
      await getAuth().api.verifyTOTP({ headers: requestHeaders, body: { code: code.data } });
    }
  } catch (error) {
    if (isRateLimitError(error)) return rateLimitError;
    return { error: "O código expirou ou está incorreto. Confira seu aplicativo autenticador ou código de recuperação." };
  }
  cookieStore.delete(mfaPendingCookie);
  redirect(destinationPath(invite));
}

export async function registerOrganization(_: AuthResult, form: FormData): Promise<AuthResult> {
  const { db } = await requireIdentity();
  const parsed = z.string().trim().min(2).max(120).safeParse(form.get("name"));
  if (!parsed.success) return { error: "Informe um nome de loja entre 2 e 120 caracteres." };

  const { data, error } = await db.rpc("create_organization", { p_name: parsed.data });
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
  if (!current) redirect(withInvitation("/entrar", token));
  if (current.needsMfa) redirect(verificationPath(token));
  const { data, error } = await current.db.rpc("accept_organization_invitation", { p_token: token });
  if (error || typeof data !== "string") return { error: "Convite indisponível. Use o e-mail convidado ou solicite um novo link." };

  await rememberOrganization(data);
  redirect("/dashboard");
}
