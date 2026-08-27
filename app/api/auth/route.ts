import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  constantTimeEqual,
  sessionToken,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    console.error("[api/auth]", "APP_PASSWORD не настроен");
    return NextResponse.json({ error: "APP_PASSWORD не настроен" }, { status: 500 });
  }

  let password = "";
  try {
    const body = await req.json();
    password = typeof body?.password === "string" ? body.password : "";
  } catch {
    // тело не JSON — пароль остаётся пустым и сравнение провалится
  }

  if (!(await constantTimeEqual(password, expected))) {
    return NextResponse.json({ error: "Неверный пароль" }, { status: 401 });
  }

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(SESSION_COOKIE, await sessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return res;
}
