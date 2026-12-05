import "server-only";
import { z } from "zod";
import { providerRequest } from "./http";

export const asaasEnvironment = z.enum(["sandbox", "production"]);
export type AsaasEnvironment = z.infer<typeof asaasEnvironment>;
export const asaasSecrets = z.object({ token: z.string().min(10).max(512), webhookToken: z.string().min(32).max(128) });
export type AsaasSecrets = z.infer<typeof asaasSecrets>;

const safeID = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const validDate = z.iso.date();
const customerSchema = z.object({ id: safeID, cpfCnpj: z.string().nullish(), externalReference: z.string().nullish() });
const paymentSchema = z.object({
  id: safeID,
  customer: safeID,
  billingType: z.literal("BOLETO"),
  externalReference: z.string().nullish(),
  value: z.number().finite().positive(),
  netValue: z.number().finite().nullish(),
  status: z.string().max(80),
  dueDate: validDate,
  paymentDate: validDate.nullish(),
  clientPaymentDate: validDate.nullish(),
  creditDate: validDate.nullish(),
  invoiceUrl: z.string().nullish(),
  bankSlipUrl: z.string().nullish(),
  installment: safeID.nullish(),
  deleted: z.boolean().optional(),
});
export type AsaasPayment = z.infer<typeof paymentSchema>;
const paymentListSchema = z.object({ data: z.array(z.object({ id: safeID })), hasMore: z.boolean().optional() });
const customerListSchema = z.object({ data: z.array(customerSchema), hasMore: z.boolean().optional() });

function accountOrigin(environment: AsaasEnvironment) {
  if (environment === "production") {
    if (process.env.ALLOW_ASAAS_PRODUCTION !== "true") throw new Error("asaas_production_disabled");
    return "https://api.asaas.com";
  }
  return "https://api-sandbox.asaas.com";
}

export function asaasApi(environment: AsaasEnvironment, token: string) {
  const origin = accountOrigin(environment);
  const request = <T>(path: string, schema: z.ZodType<T>, body?: object) =>
    providerRequest("asaas", origin, path, {
      access_token: token,
      "User-Agent": "TramaGestao/1.0",
    }, schema, body);

  return {
    wallet: () => request("/v3/wallets/", z.object({ data: z.array(z.object({ id: safeID })).length(1), hasMore: z.boolean().optional() })),
    listCustomers: (filter: { externalReference: string } | { cpfCnpj: string }) =>
      request("/v3/customers?" + new URLSearchParams({ ...filter, limit: "2" }), customerListSchema),
    createCustomer: (customer: { name: string; cpfCnpj: string; externalReference: string }) =>
      request("/v3/customers", customerSchema, { ...customer, notificationDisabled: true }),
    findPayment: (externalReference: string) =>
      request("/v3/payments?" + new URLSearchParams({ externalReference, limit: "2", billingType: "BOLETO" }), paymentListSchema),
    payment: (id: string) => request("/v3/payments/" + encodeURIComponent(id), paymentSchema),
    barcode: (id: string) => request("/v3/payments/" + encodeURIComponent(id) + "/identificationField", z.object({
      identificationField: z.string().regex(/^[0-9 .-]{30,75}$/).transform((v) => v.replace(/[^0-9]/g, "")),
    })),
    createPayment: (body: { customer: string; value: number; dueDate: string; externalReference: string }) =>
      request("/v3/payments", paymentSchema, { ...body, billingType: "BOLETO", description: "Compra na loja" }),
  };
}

export function officialAsaasUrl(input: string | null | undefined) {
  try {
    const url = new URL(input ?? "");
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (url.hostname === "asaas.com" || url.hostname.endsWith(".asaas.com")) return url.href;
  } catch {}
  return null;
}
