import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const stubs = vi.hoisted(() => ({ rpc: vi.fn(), loadIntegration: vi.fn() }));
vi.mock("@/lib/db/client", () => ({
  createAdminDataClient: () => ({ rpc: stubs.rpc }),
}));
vi.mock("@/lib/integrations/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/integrations/store")>(),
  loadIntegration: stubs.loadIntegration,
}));

import { POST as receiveAsaas } from "@/app/api/integrations/asaas/[organization]/route";
import { GET as verifyWhatsApp, POST as receiveWhatsApp } from "@/app/api/integrations/whatsapp/[organization]/route";

const organization = "52500000-0000-4000-8000-000000000001";
const reference = "55500000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ organization }) };
const testToken = "fixture-".repeat(5);
const testSecret = "fixture-meta-secret";
const phoneId = "555018282";
const asaasBody = {
  id: "evt_fixture",
  event: "PAYMENT_RECEIVED",
  payment: { id: "pay_fixture", billingType: "BOLETO", externalReference: reference, value: 199.9 },
};

function postAsaas(token: string, body = asaasBody) {
  return receiveAsaas(new Request("https://trama.example.test/api/integrations/asaas/" + organization, {
    method: "POST", headers: { "asaas-access-token": token }, body: JSON.stringify(body),
  }), context);
}

function whatsappBody(number: string) {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{
      changes: [{
        field: "messages",
        value: {
          metadata: { phone_number_id: number },
          statuses: [{ id: "wamid.fixture", status: "delivered", timestamp: "1785121500", biz_opaque_callback_data: reference }],
        },
      }],
    }],
  });
}

function postWhatsApp(body: string, signedBody = body) {
  const signature = "sha256=" + createHmac("sha256", testSecret).update(signedBody).digest("hex");
  return receiveWhatsApp(new Request("https://trama.example.test/api/integrations/whatsapp/" + organization, {
    method: "POST", headers: { "x-hub-signature-256": signature }, body,
  }), context);
}

beforeEach(() => {
  stubs.rpc.mockReset().mockResolvedValue({ error: null });
  stubs.loadIntegration.mockReset().mockResolvedValue({
    account_id: phoneId, enabled: false,
    secrets: { webhookToken: testToken, verifyToken: testToken, appSecret: testSecret },
  });
});

describe("Asaas webhook", () => {
  it("checks the organization secret before accepting an event", async () => {
    expect((await postAsaas("invalid")).status).toBe(401);
    expect(stubs.rpc).not.toHaveBeenCalled();
  });

  it("queues a minimal reconciliation reference even when outbound requests are paused", async () => {
    expect((await postAsaas(testToken)).status).toBe(204);
    expect(stubs.loadIntegration).toHaveBeenCalledWith(expect.anything(), organization, "asaas", true);
    expect(stubs.rpc).toHaveBeenCalledWith("ingest_integration_event", {
      p_organization_id: organization, p_provider: "asaas", p_external_id: "evt_fixture",
      p_event_type: "PAYMENT_RECEIVED", p_data: { payment_id: "pay_fixture", reference },
    });
  });

  it("acknowledges unrelated billing types and returns a retriable status on queue failure", async () => {
    expect((await postAsaas(testToken, { ...asaasBody, payment: { ...asaasBody.payment, billingType: "PIX" } })).status).toBe(204);
    expect(stubs.rpc).not.toHaveBeenCalled();
    stubs.rpc.mockResolvedValue({ error: new Error("fixture: unavailable database") });
    expect((await postAsaas(testToken)).status).toBe(503);
  });
});

describe("WhatsApp webhook", () => {
  it("echoes a matching subscription challenge as plain text", async () => {
    const url = "https://trama.example.test/?hub.mode=subscribe&hub.challenge=1042&hub.verify_token=" + testToken;
    const verified = await verifyWhatsApp(new Request(url), context);
    expect(verified.status).toBe(200);
    expect(await verified.text()).toBe("1042");
    expect((await verifyWhatsApp(new Request(url.replace(testToken, "invalid")), context)).status).toBe(403);
  });

  it("rejects altered bytes and ignores status from a different business phone", async () => {
    const body = whatsappBody(phoneId);
    expect((await postWhatsApp(body + " ", body)).status).toBe(401);
    expect((await postWhatsApp(whatsappBody("555999999"))).status).toBe(204);
    expect(stubs.rpc).not.toHaveBeenCalled();
  });

  it("queues a stable event key and only the status fields needed for processing", async () => {
    const body = whatsappBody(phoneId);
    expect((await postWhatsApp(body)).status).toBe(204);
    expect((await postWhatsApp(body)).status).toBe(204);
    const [first, second] = stubs.rpc.mock.calls;
    expect(first).toEqual(second);
    expect(first).toEqual(["ingest_integration_event", {
      p_organization_id: organization, p_provider: "whatsapp", p_external_id: expect.stringMatching(/^[a-f0-9]{64}$/),
      p_event_type: "delivered", p_data: { message_id: "wamid.fixture", status: "delivered", timestamp: "1785121500", reference },
    }]);
  });
});
