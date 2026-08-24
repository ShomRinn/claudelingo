import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, constantTimeEqual, sessionToken } from "@/lib/auth";

const PUBLIC_PATHS = new Set(["/login", "/api/auth"]);

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const cookie = req.cookies.get(SESSION_COOKIE)?.value;
  if (cookie && (await constantTimeEqual(cookie, await sessionToken()))) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  // Всё, кроме статики Next и файлов public/
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico|mp3)$).*)"],
};
