import "server-only";
import { z } from "zod";
import { createHmac } from "node:crypto";
import { providerRequest } from "./http";
import { secureEquals } from "./secrets";

export const whatsappSecrets = z.object({
  token: z.string().min(10).max(1024),
  appSecret: z.string().regex(/^[a-fA-F0-9]{32}$/),
  verifyToken: z.string().min(32).max(128),
});
export type WhatsAppSecrets = z.infer<typeof whatsappSecrets>;

function version() {
  const graphVersion = process.env.WHATSAPP_GRAPH_VERSION ?? "";
  if (!/^v[0-9]+\.[0-9]+$/.test(graphVersion)) throw new Error("whatsapp_graph_version_unavailable");
  return graphVersion;
}

export function whatsappApi(phoneNumberId: string, token: string) {
  const path = "/" + version() + "/" + encodeURIComponent(phoneNumberId);
  const request = <T>(endpoint: string, schema: z.ZodType<T>, body?: object) =>
    providerRequest("whatsapp", "https://graph.facebook.com", endpoint, {
      Authorization: "Bearer " + token,
    }, schema, body);
  return {
    info: () => request(path + "?fields=id,display_phone_number,verified_name", z.object({
      id: z.string(), display_phone_number: z.string(), verified_name: z.string().optional(),
    })),
    sendTemplate: (input: { to: string; templateName: string; language: string; parameters: string[]; reference: string }) =>
      request(path + "/messages", z.object({ messages: z.array(z.object({ id: z.string().max(512) })).nonempty() }), {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: input.to,
        type: "template",
        biz_opaque_callback_data: input.reference,
        template: {
          name: input.templateName,
          language: { code: input.language },
          components: [{ type: "body", parameters: input.parameters.map((text) => ({ type: "text", text })) }],
        },
      }),
  };
}

export function verifyWebhookSignature(signature: string | null, body: Buffer, secret: string) {
  return secureEquals(signature, "sha256=" + createHmac("sha256", secret).update(body).digest("hex"));
}
