export const automationSteps = {
  issued: "Boleto emitido",
  before_3: "3 dias antes do vencimento",
  before_1: "1 dia antes do vencimento",
  due: "No dia do vencimento",
  after_3: "3 dias em atraso",
  after_7: "7 dias em atraso",
  paid: "Após confirmação do pagamento",
} as const;

export type Step = keyof typeof automationSteps;

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function formatBRL(cents: number) {
  return brl.format(cents / 100);
}

export function dateBR(date: string) {
  const [year, month, day] = date.slice(0, 10).split("-");
  return [day, month, year].join("/");
}

export function brCivilTime(instant = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return { date: [get("year"), get("month"), get("day")].join("-"), hour: Number(get("hour")) };
}

export function nextSendTime(instant = new Date()) {
  const local = brCivilTime(instant);
  if (local.hour >= 9 && local.hour < 18) return null;
  const sameDay = new Date(local.date + "T12:00:00.000Z");
  sameDay.setUTCDate(sameDay.getUTCDate() + (local.hour >= 18 ? 1 : 0));
  return sameDay.toISOString();
}

export function normalizePhone(input: string | null) {
  const digits = input?.replace(/[^0-9]/g, "") ?? "";
  const international = digits.length === 10 || digits.length === 11 ? "55" + digits : digits;
  return /^55[1-9][0-9](?:9[0-9]{8}|[2-5][0-9]{7})$/.test(international) ? international : null;
}

export function validCpfCnpj(input: string | null) {
  const digits = input?.replace(/\D/g, "") ?? "";
  if (/^(\d)\1+$/.test(digits)) return null;
  const check = (base: string, weights: number[]) =>
    [...base].reduce((sum, digit, index) => sum + Number(digit) * weights[index], 0) % 11;
  if (digits.length === 11) {
    for (const length of [9, 10]) {
      const remainder = check(digits.slice(0, length), Array.from({ length }, (_, i) => length + 1 - i));
      if (Number(digits[length]) !== (remainder < 2 ? 0 : 11 - remainder)) return null;
    }
    return digits;
  }
  if (digits.length === 14) {
    for (const weights of [[5,4,3,2,9,8,7,6,5,4,3,2],[6,5,4,3,2,9,8,7,6,5,4,3,2]]) {
      const remainder = check(digits.slice(0, weights.length), weights);
      if (Number(digits[weights.length]) !== (remainder < 2 ? 0 : 11 - remainder)) return null;
    }
    return digits;
  }
  return null;
}

export function canSend(status: string, registrationCancelled: boolean, step: Step) {
  if (step === "paid") return ["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"].includes(status);
  if (registrationCancelled) return false;
  if (step === "after_3" || step === "after_7") return status === "OVERDUE";
  if (step === "issued") return status === "PENDING" || status === "OVERDUE";
  return status === "PENDING";
}

export function templateParameters(step: Step, data: {
  name: string; store: string; cents: number; due: string; link: string;
}) {
  const basic = [data.name, data.store, formatBRL(data.cents)];
  if (step === "paid") return basic;
  return step === "after_3" || step === "after_7" ? [...basic, data.link] : [...basic, dateBR(data.due), data.link];
}
