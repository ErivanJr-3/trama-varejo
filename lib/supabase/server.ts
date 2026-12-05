import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { authCookieOptions, getSupabaseConfig } from "./config";

export async function createClient() {
  const config = getSupabaseConfig();
  if (!config) throw new Error("Supabase Auth requer a URL do projeto e a chave publicável.");
  const [cookieStore, requestHeaders] = await Promise.all([cookies(), headers()]);
  const userAgent = requestHeaders.get("user-agent");

  return createServerClient(config.url, config.key, {
    cookieOptions: authCookieOptions,
    global: userAgent ? { headers: { "User-Agent": userAgent.slice(0, 250) } } : undefined,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components recebem a sessão já renovada pelo proxy.
        }
      },
    },
  });
}
