import { createHash } from "node:crypto";
import { z } from "zod";
import { createAdminDataClient } from "@/lib/db/client";
import { boundedRequestBody, decodeJson } from "@/lib/integrations/http";
import { secureEquals } from "@/lib/integrations/secrets";
import { loadIntegration, requireOk } from "@/lib/integrations/store";
import { verifyWebhookSignature } from "@/lib/integrations/whatsapp";

export const runtime = "nodejs";

const deliveryStatus = z.object({
  id: z.string().regex(/^[A-Za-z0-9_=+./-]{1,512}$/),
  status: z.enum(["sent","delivered","read","failed"]),
  timestamp: z.string().regex(/^\d{1,12}$/),
  biz_opaque_callback_data: z.string().max(512).optional(),
});
const webhook = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({ changes: z.array(z.object({
    field: z.string(),
    value: z.object({
      metadata: z.object({ phone_number_id: z.string() }).optional(),
      statuses: z.array(z.unknown()).max(100).optional(),
    }),
  })).max(20) })).max(20),
});

type Context = { params: Promise<{ organization: string }> };

export async function GET(request: Request, context: Context) {
  const organizationId = (await context.params).organization;
  const params = new URL(request.url).searchParams;
  const challenge = params.get("hub.challenge") ?? "";
  if (!z.uuid().safeParse(organizationId).success || params.get("hub.mode") !== "subscribe" || !/^\d{1,32}$/.test(challenge)) {
    return new Response(null, { status: 403 });
  }
  try {
    const integration = await loadIntegration(createAdminDataClient(), organizationId, "whatsapp", true);
    if (!integration || !secureEquals(params.get("hub.verify_token"), integration.secrets.verifyToken)) {
      return new Response(null, { status: 403 });
    }
    return new Response(challenge, { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function POST(request: Request, context: Context) {
  const organizationId = (await context.params).organization;
  const signature = request.headers.get("x-hub-signature-256");
  if (!z.uuid().safeParse(organizationId).success || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) {
    return new Response(null, { status: 401 });
  }
  const body = await boundedRequestBody(request).catch(() => null);
  if (!body) return new Response(null, { status: 413 });
  try {
    const db = createAdminDataClient();
    const integration = await loadIntegration(db, organizationId, "whatsapp", true);
    if (!integration || !verifyWebhookSignature(signature, body, integration.secrets.appSecret)) {
      return new Response(null, { status: 401 });
    }
    const parsed = webhook.safeParse(decodeJson(body));
    if (!parsed.success) return new Response(null, { status: 400 });
    const statuses = parsed.data.entry.flatMap((entry) => entry.changes)
      .filter(({ field, value }) => field === "messages" && value.metadata?.phone_number_id === integration.account_id)
      .flatMap(({ value }) => value.statuses ?? []);
    if (statuses.length > 50) return new Response(null, { status: 413 });
    for (const status of statuses) {
      const event = deliveryStatus.safeParse(status);
      if (!event.success) continue;
      const reference = z.uuid().safeParse(event.data.biz_opaque_callback_data);
      const eventId = createHash("sha256").update([event.data.id, event.data.status, event.data.timestamp].join(":")).digest("hex");
      requireOk(await db.rpc("ingest_integration_event", {
        p_organization_id: organizationId, p_provider: "whatsapp", p_external_id: eventId,
        p_event_type: event.data.status,
        p_data: {
          message_id: event.data.id, status: event.data.status, timestamp: event.data.timestamp,
          reference: reference.success ? reference.data : null,
        },
      }));
    }
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
