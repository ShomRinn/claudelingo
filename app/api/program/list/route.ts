import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";

/** Библиотека: все проекты с прогрессом (для галереи на главной). */
export async function GET() {
  const supabase = getSupabase();
  const [{ data: programs, error }, { data: chapters }] = await Promise.all([
    supabase.from("programs").select("id, title, lang, emoji, created_at").order("id"),
    supabase.from("chapters").select("program_id, status"),
  ]);
  if (error) {
    console.error("[api/program/list]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const active = await activeProgramId(supabase);
  const list = (programs ?? []).map((p) => {
    const own = (chapters ?? []).filter((c) => c.program_id === p.id);
    return {
      ...p,
      chapters: own.length,
      done: own.filter((c) => c.status === "done").length,
    };
  });
  return NextResponse.json({ programs: list, active });
}
