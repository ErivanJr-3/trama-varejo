import "server-only";

import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().max(254).email();
export const passwordSchema = z.string().min(12).max(128);
export const uuidSchema = z.string().uuid();
export const otpSchema = z.string().trim().regex(/^\d{6}$/);
export const backupCodeSchema = z.string().trim().regex(/^[A-Za-z0-9-]{8,32}$/);
export const resetTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export const mfaPendingCookie = "trama_verificar";

export function invitationToken(value: unknown) {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function appOrigin() {
  const configured = process.env.APP_URL ?? process.env.BETTER_AUTH_URL;
  const deployment = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null;
  const origin = new URL(configured ?? deployment ?? "http://localhost:3000");
  if (origin.protocol !== "https:" && !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname))) {
    throw new Error("APP_URL precisa indicar a origem HTTPS da aplicação.");
  }
  return origin.origin;
}

export function withInvitation(path: string, invite: string | null) {
  return invite ? `${path}${path.includes("?") ? "&" : "?"}convite=${encodeURIComponent(invite)}` : path;
}

export function destinationPath(invite: string | null) {
  return invite ? `/convite?token=${encodeURIComponent(invite)}` : "/dashboard";
}

export function verificationPath(invite: string | null) {
  return withInvitation("/verificar", invite);
}

export function demoAvailable() {
  if (process.env.VERCEL || !process.env.TRAMA_DEMO_EMAIL || !process.env.TRAMA_DEMO_PASSWORD) return false;
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL ?? "").hostname);
  } catch {
    return false;
  }
}
