import { NextResponse } from "next/server";
import { appOrigin } from "@/lib/auth-flow";

export function GET() {
  return NextResponse.redirect(new URL("/entrar?aviso=link", appOrigin()), {
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
