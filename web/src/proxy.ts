// Личная ссылка друга: код из ?friend= запоминается до покупки.
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  const code = request.nextUrl.searchParams.get("friend");
  if (code && /^[A-Za-z0-9]{6,32}$/.test(code)) {
    response.cookies.set("friend", code, { httpOnly: true, sameSite: "lax", maxAge: 30 * 24 * 60 * 60, path: "/" });
  }
  return response;
}

export const config = { matcher: [{ source: "/:path*", has: [{ type: "query", key: "friend" }] }] };
