import "server-only";

import { createHmac } from "node:crypto";
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { cookies, headers } from "next/headers";
import { appOrigin } from "@/lib/auth-flow";
import { authMailConfigured, sendAuthMail } from "@/lib/auth-mail";
import { getDatabasePool } from "@/lib/db/pool";

const timestampFields = { createdAt: "created_at", updatedAt: "updated_at" };

export function authConfigured() {
  return Boolean(process.env.DATABASE_URL && (process.env.BETTER_AUTH_SECRET?.length ?? 0) >= 32);
}

function initializeAuth() {
  if (!authConfigured()) throw new Error("A configuração de autenticação está pendente.");
  const previewUrl = process.env.DEV_PREVIEW_URL;
  return betterAuth({
    appName: "Trama",
    baseURL: appOrigin(),
    secret: process.env.BETTER_AUTH_SECRET!,
    database: getDatabasePool(),
    trustedOrigins: previewUrl && !process.env.VERCEL ? [new URL(previewUrl).origin] : [],
    advanced: {
      cookiePrefix: "trama",
      useSecureCookies: process.env.NODE_ENV === "production",
      database: { generateId: "uuid" },
    },
    logger: { disabled: true },
    user: {
      modelName: "identity_users",
      fields: { ...timestampFields, emailVerified: "email_verified" },
    },
    session: {
      modelName: "identity_sessions",
      fields: {
        ...timestampFields, expiresAt: "expires_at", userId: "user_id", userAgent: "user_agent", ipAddress: "ip_address",
      },
    },
    account: {
      modelName: "identity_accounts",
      fields: {
        ...timestampFields, userId: "user_id", accountId: "account_id", providerId: "provider_id",
        accessToken: "access_token", refreshToken: "refresh_token", idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at", refreshTokenExpiresAt: "refresh_token_expires_at",
      },
    },
    verification: { modelName: "identity_verifications", fields: { ...timestampFields, expiresAt: "expires_at" } },
    emailAndPassword: {
      enabled: true,
      disableSignUp: !authMailConfigured(),
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 900,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => sendAuthMail(
        user.email, "Redefinição de senha na Trama",
        `Use este link para escolher uma nova senha na Trama. O link expira em 15 minutos.\n\n${url}`,
      ),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      expiresIn: 1800,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }) => sendAuthMail(
        user.email, "Confirme seu e-mail na Trama",
        `Confirme seu endereço para entrar na Trama. O link expira em 30 minutos.\n\n${url}`,
      ),
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/two-factor/verify-totp" && ctx.path !== "/two-factor/verify-backup-code") return;
        const returned = ctx.context.returned;
        if (!returned || typeof returned !== "object" || !("token" in returned) || typeof returned.token !== "string") return;
        const session = ctx.context.newSession?.session ?? ctx.context.session?.session;
        if (!session) return;
        await getDatabasePool().query(
          "update public.identity_sessions set mfa_verified_at = now() where id = $1 and user_id = $2",
          [session.id, session.userId],
        );
      }),
    },
    plugins: [
      twoFactor({
        issuer: "Trama",
        schema: {
          user: { fields: { twoFactorEnabled: "two_factor_enabled" } },
          twoFactor: {
            modelName: "identity_two_factors",
            fields: {
              userId: "user_id", backupCodes: "backup_codes",
              failedVerificationCount: "failed_verification_count", lockedUntil: "locked_until",
            },
          },
        },
      }),
      nextCookies(),
    ],
  });
}

let auth: ReturnType<typeof initializeAuth> | undefined;

export function getAuth() {
  return auth ??= initializeAuth();
}

export async function authRequestHeaders() {
  const request = new Headers(await headers());
  const currentCookies = (await cookies()).toString();
  if (currentCookies) request.set("cookie", currentCookies);
  else request.delete("cookie");
  return request;
}

export function isRateLimitError(error: unknown) {
  return Boolean(error && typeof error === "object"
    && (("statusCode" in error && error.statusCode === 429)
      || ("status" in error && error.status === "TOO_MANY_REQUESTS")));
}

export async function allowAuthAttempt(headers: Headers, action: string, subject?: string) {
  const ip = process.env.VERCEL
    ? headers.get("x-vercel-forwarded-for")?.split(",", 1)[0]?.trim()
    : null;
  const limits = [ ...(ip ? [{ scope: `ip:${ip}`, limit: 50 }] : []),
    ...(subject ? [{ scope: `account:${subject}`, limit: 10 }] : []),
  ];
  const now = Date.now();
  const windowStart = now - 15 * 60_000;
  for (const { scope, limit } of limits) {
    const key = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(`${action}:${scope}`).digest("hex");
    const { rows } = await getDatabasePool().query<{ count: number }>(
      `insert into public.identity_rate_limits (id, key, count, last_request)
       values (gen_random_uuid(), $1, 1, $2)
       on conflict (key) do update set
         count = case when identity_rate_limits.last_request < $3 then 1
                      else least(identity_rate_limits.count + 1, $4) end,
         last_request = case when identity_rate_limits.last_request < $3 then $2
                             else identity_rate_limits.last_request end
       returning count`,
      [key, now, windowStart, limit + 1],
    );
    if (rows[0].count > limit) return false;
  }
  return true;
}
