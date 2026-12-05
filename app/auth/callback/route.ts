import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { appOrigin, authDestination, destinationPath, invitationToken, recoveryCookie } from "@/lib/auth-flow";
import { authCookieOptions, getSupabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const acceptedTypes = ["email", "signup", "recovery", "invite", "magiclink"] as const;
const privateRedirect = { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } };

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const origin = appOrigin();
  const fail = () => NextResponse.redirect(new URL("/entrar?aviso=link", origin), privateRedirect);
  if (!getSupabaseConfig()) return fail();

  const code = query.get("code");
  const hash = query.get("token_hash");
  const type = query.get("type") as EmailOtpType | null;
  if (!code && !(hash && type && acceptedTypes.some((allowed) => allowed === type))) return fail();

  const supabase = await createClient();
  const auth = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : await supabase.auth.verifyOtp({ token_hash: hash!, type: type! });
  if (auth.error) return fail();

  const recovered = code
    ? "redirectType" in auth.data && auth.data.redirectType === "recovery"
    : type === "recovery";
  const invite = invitationToken(query.get("convite"));
  const target = recovered ? "redefinir" : authDestination(query.get("destino") === "convite" ? "convite" : null, invite);
  const response = NextResponse.redirect(new URL(destinationPath(target, invite), origin), privateRedirect);
  if (recovered) {
    const access = await supabase.auth.getClaims();
    const sessionId = access.data?.claims.session_id;
    if (typeof sessionId !== "string") return fail();
    response.cookies.set(recoveryCookie, sessionId, { ...authCookieOptions, path: "/", maxAge: 900 });
  }
  return response;
}
