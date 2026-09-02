import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { PROGRAM_COOKIE } from "@/lib/activeProgram";

/** Выбор активного проекта в библиотеке: кладём id в cookie. */
export async function POST(req: NextRequest) {
  let programId = 0;
  try {
    const body = await req.json();
    programId = Number(body?.programId) || 0;
  } catch {
    // 400 ниже
  }
  if (!programId) {
    return NextResponse.json({ error: "Нужен programId" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data } = await supabase
    .from("programs")
    .select("id")
    .eq("id", programId)
    .maybeSingle();
  if (!data) {
    return NextResponse.json({ error: `Проект ${programId} не найден` }, { status: 404 });
  }

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(PROGRAM_COOKIE, String(programId), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 24 * 60 * 60,
  });
  return res;
}
