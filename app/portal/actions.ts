"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { appOrigin } from "@/lib/auth-flow";
import { newPortalToken, portalCookie, portalSessionSeconds, portalTokenHash } from "@/lib/portal/session";
import { createAdminDataClient } from "@/lib/db/client";
import { getWorkspace } from "@/lib/workspace";

export type PortalActionState = { error?: string; link?: string };

const portalLinkScope = z.object({ organization: z.guid(), customer: z.guid() });

async function requestPortalOrigin() {
  const preview = process.env.DEV_PREVIEW_URL;
  if (!process.env.VERCEL && preview) {
    const allowed = new URL(preview).origin;
    if ((await headers()).get("origin") === allowed) return allowed;
  }
  return appOrigin();
}

export async function issuePortalLink(_: PortalActionState, formData: FormData): Promise<PortalActionState> {
  const scope = portalLinkScope.safeParse({
    organization: formData.get("organization"),
    customer: formData.get("customer"),
  });
  if (!scope.success) return { error: "Selecione um cliente válido." };

  const { db, organization, role } = await getWorkspace();
  if (organization.id !== scope.data.organization || !["owner", "manager", "finance"].includes(role)) {
    return { error: "Você não tem acesso para emitir este link." };
  }

  const url = new URL("/portal/convite", await requestPortalOrigin());
  const token = newPortalToken();
  const { error } = await db.rpc("issue_customer_portal_link", {
    p_organization_id: organization.id,
    p_customer_id: scope.data.customer,
    p_token_hash: portalTokenHash(token),
  });
  if (error) {
    return { error: error.code === "22023" ? error.message : "Não foi possível gerar o link." };
  }

  url.hash = token;
  return { link: url.href };
}

export async function redeemPortalLink(_: PortalActionState, formData: FormData): Promise<PortalActionState> {
  const linkHash = portalTokenHash(formData.get("token"));
  if (!linkHash) return { error: "Use o link de acesso que sua loja enviou." };

  const sessionToken = newPortalToken();
  let redeemed = false;
  try {
    const { data, error } = await createAdminDataClient().rpc("redeem_customer_portal_link", {
      p_token_hash: linkHash,
      p_session_hash: portalTokenHash(sessionToken),
    });
    if (error) return { error: "O acesso está indisponível no momento. Tente novamente mais tarde." };
    redeemed = data === true;
  } catch {
    return { error: "O acesso está indisponível no momento. Tente novamente mais tarde." };
  }
  if (!redeemed) return { error: "O link venceu ou já foi usado. Peça um novo à sua loja." };

  (await cookies()).set(portalCookie, sessionToken, {
    path: "/portal",
    httpOnly: true,
    secure: new URL(await requestPortalOrigin()).protocol === "https:",
    sameSite: "strict",
    maxAge: portalSessionSeconds,
  });
  redirect("/portal");
}

export async function endPortalSession() {
  const store = await cookies();
  const hash = portalTokenHash(store.get(portalCookie)?.value);
  if (hash) {
    const { error } = await createAdminDataClient().rpc("end_customer_portal_session", { p_session_hash: hash });
    if (error) throw new Error("Não foi possível encerrar a sessão.");
  }
  store.set(portalCookie, "", {
    path: "/portal",
    httpOnly: true,
    secure: new URL(await requestPortalOrigin()).protocol === "https:",
    sameSite: "strict",
    maxAge: 0,
  });
  redirect("/portal/acessar");
}
