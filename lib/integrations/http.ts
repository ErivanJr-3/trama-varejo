import "server-only";
import { z } from "zod";

export class ProviderError extends Error {
  constructor(readonly provider: string, readonly status: number | null) {
    super(status ? provider + "_http_" + status : provider + "_uncertain");
  }
}

export async function providerRequest<T>(
  provider: string, origin: string, path: string, headers: Record<string, string>,
  schema: z.ZodType<T>, body?: object,
) {
  let response: Response;
  try {
    response = await fetch(origin + path, {
      method: body ? "POST" : "GET",
      headers: { Accept: "application/json", "Content-Type": "application/json", ...headers },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
  } catch {
    throw new ProviderError(provider, null);
  }
  if (!response.ok) throw new ProviderError(provider, response.status);
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new ProviderError(provider, null);
  return parsed.data;
}

const maxBodyLength = 128 * 1024;
export async function boundedRequestBody(request: Request) {
  if (Number(request.headers.get("content-length")) > maxBodyLength) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodyLength) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    reader.releaseLock();
  }
}

export function decodeJson(body: Buffer): unknown {
  try { return JSON.parse(body.toString("utf8")); } catch { return null; }
}
