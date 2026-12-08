import { NextResponse } from "next/server";
import { appOrigin, invitationToken, withInvitation } from "@/lib/auth-flow";

export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const invite = invitationToken(query.get("convite"));
  const notice = query.has("error") ? "link" : "confirmado";
  const target = withInvitation(`/entrar?aviso=${notice}`, invite);
  return NextResponse.redirect(new URL(target, appOrigin()), {
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
