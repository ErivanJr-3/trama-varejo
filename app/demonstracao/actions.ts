"use server";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { z } from "zod";
import { createAdminDataClient } from "@/lib/db/client";

type DemoFormState = { status: "success" | "error"; message: string } | null;

const requestSchema = z.object({
  email: z.email().max(254),
  storeName: z.string().min(2).max(120),
  consent: z.literal("on"),
});

const success: DemoFormState = {
  status: "success",
  message: "Solicitação registrada. A equipe pode entrar em contato pelo e-mail informado.",
};

export async function requestDemo(_previous: DemoFormState, formData: FormData): Promise<DemoFormState> {
  if (formData.get("website")) return success;

  const request = requestSchema.safeParse({
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    storeName: String(formData.get("storeName") ?? "").trim(),
    consent: formData.get("consent"),
  });

  if (!request.success) {
    return { status: "error", message: "Informe o nome da loja, um e-mail válido e confirme a autorização de contato." };
  }

  const pepper = process.env.DEMO_REQUEST_PEPPER;
  if (!pepper || pepper.length < 32) {
    return { status: "error", message: "O formulário está indisponível. Você pode criar uma conta para conhecer a plataforma." };
  }

  const requestHeaders = await headers();
  const forwardingHeader = process.env.VERCEL === "1" ? requestHeaders.get("x-vercel-forwarded-for") : null;
  const address = forwardingHeader?.split(",")[0]?.trim() ?? "";
  const fingerprint = createHmac("sha256", pepper).update(isIP(address) ? address : "unavailable").digest("hex");

  try {
    const { data, error } = await createAdminDataClient().rpc("register_demo_request", {
      p_email: request.data.email,
      p_store_name: request.data.storeName,
      p_fingerprint: fingerprint,
    });

    if (error) {
      console.error("Falha ao registrar solicitação de demonstração", { code: error.code });
      return { status: "error", message: "O formulário está indisponível no momento. Tente novamente mais tarde." };
    }

    return data ? success : { status: "error", message: "Limite de solicitações atingido. Tente novamente mais tarde." };
  } catch {
    return { status: "error", message: "O formulário está indisponível no momento. Tente novamente mais tarde." };
  }
}
