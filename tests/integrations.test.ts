import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { createHmac } from "node:crypto";
import { asaasApi, officialAsaasUrl } from "../lib/integrations/asaas";
import { canSend, nextSendTime, normalizePhone, templateParameters, validCpfCnpj } from "../lib/integrations/domain";
import { encryptCredentials, decryptCredentials, secureEquals } from "../lib/integrations/secrets";
import { verifyWebhookSignature, whatsappApi } from "../lib/integrations/whatsapp";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Asaas", () => {
  it("reads sandbox wallet identity without emitting a charge", async () => {
    const fetcher = vi.fn(async () => Response.json({ data: [{ id: "sandbox-wallet" }], hasMore: false }));
    vi.stubGlobal("fetch", fetcher);

    await expect(asaasApi("sandbox", "sandbox-test-token").wallet()).resolves.toMatchObject({
      data: [{ id: "sandbox-wallet" }],
    });
    expect(fetcher).toHaveBeenCalledWith("https://api-sandbox.asaas.com/v3/wallets/", expect.objectContaining({
      method: "GET", redirect: "error", headers: expect.objectContaining({ access_token: "sandbox-test-token" }),
    }));
  });

  it("fails closed without explicit approval for production", () => {
    vi.stubEnv("ALLOW_ASAAS_PRODUCTION", "false");
    expect(() => asaasApi("production", "redacted-test-token")).toThrow("asaas_production_disabled");
  });

  it("accepts only HTTPS links from Asaas", () => {
    expect(officialAsaasUrl("https://sandbox.asaas.com/i/demo")).toBe("https://sandbox.asaas.com/i/demo");
    expect(officialAsaasUrl("https://asaas.com.example.com/i/demo")).toBeNull();
    expect(officialAsaasUrl("http://asaas.com/i/demo")).toBeNull();
    expect(officialAsaasUrl("https://tester@asaas.com/i/demo")).toBeNull();
  });

  it("validates CPF and CNPJ digits before synchronizing a customer", () => {
    expect(validCpfCnpj("529.982.247-25")).toBe("52998224725");
    expect(validCpfCnpj("11.222.333/0001-81")).toBe("11222333000181");
    expect(validCpfCnpj("111.111.111-11")).toBeNull();
    expect(validCpfCnpj("529.982.247-26")).toBeNull();
  });
});

describe("WhatsApp", () => {
  it("requires both status eligibility and a valid boleto registration", () => {
    expect(canSend("PENDING", false, "before_1")).toBe(true);
    expect(canSend("OVERDUE", false, "after_3")).toBe(true);
    expect(canSend("PENDING", false, "after_3")).toBe(false);
    expect(canSend("OVERDUE", true, "after_3")).toBe(false);
    expect(canSend("RECEIVED", false, "due")).toBe(false);
    expect(canSend("CONFIRMED", true, "paid")).toBe(true);
    expect(canSend("REFUNDED", false, "paid")).toBe(false);
  });

  it("schedules deferrals in São Paulo local time", () => {
    expect(nextSendTime(new Date("2026-12-04T11:59:00Z"))).toBe("2026-12-04T12:00:00.000Z");
    expect(nextSendTime(new Date("2026-12-04T12:00:00Z"))).toBeNull();
    expect(nextSendTime(new Date("2026-12-04T21:00:00Z"))).toBe("2026-12-05T12:00:00.000Z");
  });

  it("normalizes the Brazilian contact and preserves template variable order", () => {
    expect(normalizePhone("(11) 99999-1234")).toBe("5511999991234");
    expect(normalizePhone("+55 (11) 99999-1234")).toBe("5511999991234");
    expect(normalizePhone("1199999")).toBeNull();
    const parameters = templateParameters("issued", {
      name: "Cliente", store: "Loja", cents: 5499, due: "2026-12-04", link: "https://asaas.com/demo",
    });
    expect(parameters.map((parameter) => parameter.replace(/\s+/g, " "))).toEqual([
      "Cliente", "Loja", "R$ 54,99", "04/12/2026", "https://asaas.com/demo",
    ]);
  });

  it("posts a template with a reference for signed delivery confirmation", async () => {
    vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v25.0");
    const fetcher = vi.fn<(url: string, options: RequestInit) => Promise<Response>>()
      .mockResolvedValue(Response.json({ messages: [{ id: "wamid.example" }] }));
    vi.stubGlobal("fetch", fetcher);
    const result = await whatsappApi("123456789", "test-token").sendTemplate({
      to: "5511999991234", templateName: "boleto_emitido", language: "pt_BR", parameters: ["Cliente"], reference: "message-reference",
    });
    expect(result.messages[0].id).toBe("wamid.example");
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v25.0/123456789/messages");
    expect(JSON.parse(String(options.body))).toMatchObject({
      messaging_product: "whatsapp", template: { name: "boleto_emitido" }, biz_opaque_callback_data: "message-reference",
    });
  });

  it("rejects a signed webhook if its bytes change", () => {
    const body = Buffer.from('{"hello":"world"}');
    const signature = "sha256=" + createHmac("sha256", "meta-test-secret").update(body).digest("hex");
    expect(verifyWebhookSignature(signature, body, "meta-test-secret")).toBe(true);
    expect(verifyWebhookSignature(signature, Buffer.from('{"hello":"world"} '), "meta-test-secret")).toBe(false);
    expect(secureEquals("different", "secret")).toBe(false);
  });
});

describe("integration credentials", () => {
  it("encrypts independently per organization and provider", () => {
    vi.stubEnv("INTEGRATION_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
    const input = { token: "redacted-test-token" };
    const ciphertext = encryptCredentials("store-one", "asaas", input);
    expect(ciphertext).not.toContain(input.token);
    expect(ciphertext).not.toBe(encryptCredentials("store-one", "asaas", input));
    expect(decryptCredentials("store-one", "asaas", ciphertext)).toEqual(input);
    expect(() => decryptCredentials("store-two", "asaas", ciphertext)).toThrow();
    expect(() => decryptCredentials("store-one", "whatsapp", ciphertext)).toThrow();
  });
});
