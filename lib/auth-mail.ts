import "server-only";

import { createTransport, type Transporter } from "nodemailer";

function mailSettings() {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535 || Boolean(user) !== Boolean(pass)) return null;
  const local = process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(host);
  if (!local && (!user || !pass)) return null;
  return { from, host, port, secure: port === 465, requireTLS: !local && port !== 465, auth: user && pass ? { user, pass } : undefined };
}

export function authMailConfigured() {
  return Boolean(mailSettings());
}

let transport: Transporter | undefined;

export async function sendAuthMail(to: string, subject: string, body: string) {
  const settings = mailSettings();
  if (!settings) throw new Error("O serviço de e-mail precisa ser configurado.");
  const { from, ...connection } = settings;
  transport ??= createTransport({ ...connection, connectionTimeout: 7000, greetingTimeout: 7000, socketTimeout: 10000 });
  try {
    await transport.sendMail({ from, to, subject, text: body, disableFileAccess: true, disableUrlAccess: true });
  } catch {
    throw new Error("Não foi possível entregar o e-mail transacional.");
  }
}
