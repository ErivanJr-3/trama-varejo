import { z } from "zod";
import { createAdminDataClient } from "@/lib/db/client";
import { boundedRequestBody, decodeJson } from "@/lib/integrations/http";
import { secureEquals } from "@/lib/integrations/secrets";
import { loadIntegration, requireOk } from "@/lib/integrations/store";

export const runtime = "nodejs";

const eventSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_&.-]{1,200}$/),
  event: z.string().regex(/^[A-Z_]{1,80}$/),
  payment: z.object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
    billingType: z.string(),
    externalReference: z.string().max(200).nullish(),
  }).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ organization: string }> }) {
  const organizationId = (await context.params).organization;
  const accessToken = request.headers.get("asaas-access-token");
  if (!z.uuid().safeParse(organizationId).success || !accessToken || accessToken.length > 128) {
    return new Response(null, { status: 401 });
  }
  try {
    const db = createAdminDataClient();
    const integration = await loadIntegration(db, organizationId, "asaas", true);
    if (!integration || !secureEquals(accessToken, integration.secrets.webhookToken)) {
      return new Response(null, { status: 401 });
    }
    const body = await boundedRequestBody(request);
    if (!body) return new Response(null, { status: 413 });
    const parsed = eventSchema.safeParse(decodeJson(body));
    if (!parsed.success) return new Response(null, { status: 400 });
    const { id, event, payment } = parsed.data;
    if (!event.startsWith("PAYMENT_") || payment?.billingType !== "BOLETO") {
      return new Response(null, { status: 204 });
    }
    const reference = z.uuid().safeParse(payment.externalReference);
    requireOk(await db.rpc("ingest_integration_event", {
      p_organization_id: organizationId, p_provider: "asaas", p_external_id: id,
      p_event_type: event, p_data: { payment_id: payment.id, reference: reference.success ? reference.data : null },
    }));
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
