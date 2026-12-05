import "server-only";

import { createHash, randomBytes } from "node:crypto";

export const portalCookie = "trama_cliente";
export const portalSessionSeconds = 30 * 60;

export function newPortalToken() {
  return randomBytes(32).toString("base64url");
}

export function portalTokenHash(value: unknown) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value)) return null;
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function officialBoletoUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" && !url.username && !url.password && !url.port
      && (url.hostname === "asaas.com" || url.hostname.endsWith(".asaas.com"))
    ) return url.href;
  } catch {
    return null;
  }
  return null;
}
