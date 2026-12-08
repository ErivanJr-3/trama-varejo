import { NextResponse } from "next/server";
import { authConfigured, getAuth } from "@/lib/auth";
import { resetTokenSchema } from "@/lib/auth-flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const path = new URL(request.url).pathname;
  const reset = path.match(/^\/api\/auth\/reset-password\/([A-Za-z0-9_-]+)$/);
  if (path !== "/api/auth/verify-email" && !(reset && resetTokenSchema.safeParse(reset[1]).success)) {
    return new Response(null, { status: 404 });
  }
  if (!authConfigured()) return NextResponse.json({ error: "Autenticação indisponível." }, { status: 503 });
  const response = await getAuth().handler(request);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(response.body, { status: response.status, headers });
}
