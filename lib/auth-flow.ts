import "server-only";

import { cookies } from "next/headers";
import { z } from "zod";
import type { createClient } from "@/lib/supabase/server";

export const emailSchema = z.string().trim().toLowerCase().max(254).email();
export const passwordSchema = z.string().min(12).max(128);
export const uuidSchema = z.string().uuid();
export const otpSchema = z.string().trim().regex(/^\d{6}$/);
export const recoveryCookie = "trama_redefinicao";

export async function hasRecoverySession(supabase: Awaited<ReturnType<typeof createClient>>) {
  const requested = (await cookies()).get(recoveryCookie)?.value;
  if (!requested) return false;
  const claims = await supabase.auth.getClaims();
  return claims.data?.claims.session_id === requested;
}

export function invitationToken(value: unknown) {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function appOrigin() {
  const configured = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  const deployment = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null;
  const origin = new URL(configured ?? deployment ?? "http://localhost:3000");
  if (origin.protocol !== "https:" && !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname))) {
    throw new Error("APP_URL precisa indicar a origem HTTPS da aplicação.");
  }
  return origin.origin;
}

export function authDestination(value: unknown, invite: string | null = null) {
  return value === "redefinir" || value === "convite" ? value === "convite" && !invite ? "painel" : value : "painel";
}

export function destinationPath(destination: ReturnType<typeof authDestination>, invite: string | null = null) {
  if (destination === "redefinir") return "/redefinir";
  if (destination === "convite" && invite) return `/convite?token=${encodeURIComponent(invite)}`;
  return "/dashboard";
}

export function withInvitation(path: string, invite: string | null) {
  return invite ? `${path}?convite=${encodeURIComponent(invite)}` : path;
}

export function verificationPath(destination: ReturnType<typeof authDestination>, invite: string | null = null) {
  const query = new URLSearchParams({ destino: destination });
  if (invite) query.set("convite", invite);
  return `/verificar?${query}`;
}

export function callbackUrl(destination: ReturnType<typeof authDestination>, invite: string | null = null) {
  const url = new URL("/auth/callback", appOrigin());
  url.searchParams.set("destino", destination);
  if (invite) url.searchParams.set("convite", invite);
  return url.toString();
}

export function demoAvailable() {
  if (process.env.VERCEL || !process.env.TRAMA_DEMO_EMAIL || !process.env.TRAMA_DEMO_PASSWORD) return false;
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname);
  } catch {
    return false;
  }
}
