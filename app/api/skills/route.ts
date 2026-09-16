import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";

/**
 * Прогресс тренажёров вне словаря (числа и т.п.) по активному проекту.
 * ?prefix=num — только ключи этой темы.
 */
export async function GET(req: NextRequest) {
  const prefix = req.nextUrl.searchParams.get("prefix") ?? "";
  if (prefix && !/^[a-z]{1,16}$/.test(prefix)) {
    return NextResponse.json({ error: "Неверный prefix" }, { status: 400 });
  }
  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);
  if (!programId) return NextResponse.json({ lang: null, items: [] });

  const { data: program } = await supabase
    .from("programs")
    .select("lang")
    .eq("id", programId)
    .maybeSingle();

  let query = supabase
    .from("skill_progress")
    .select("item_key, answers_total, answers_correct, correct_streak")
    .eq("program_id", programId);
  if (prefix) query = query.like("item_key", `${prefix}:%`);
  const { data, error } = await query;
  if (error) {
    console.error("[api/skills]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ lang: program?.lang ?? null, items: data ?? [] });
}
