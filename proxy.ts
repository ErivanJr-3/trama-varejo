import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const hasSession = request.cookies.has("trama.session_token") || request.cookies.has("__Secure-trama.session_token");
  if (hasSession || request.nextUrl.pathname === "/redefinir") {
    response.headers.set("Cache-Control", "private, no-store");
  }
  if (request.nextUrl.pathname === "/redefinir") {
    response.headers.set("Referrer-Policy", "same-origin");
  }
  return response;
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2)$).*)"],
};
