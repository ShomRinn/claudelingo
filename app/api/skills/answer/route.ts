import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { applyAnswer } from "@/lib/learned";

const KEY_RE = /^[a-z]{1,16}:[a-z0-9-]{1,32}$/;

/**
 * Ответ в тренажёре вне словаря: растит серию и точность единицы учёбы.
 * Повтор с тем же clientId (очередь ответов на устройстве) не считается.
 */
export async function POST(req: NextRequest) {
  let key = "";
  let correct: boolean | null = null;
  let clientId: string | null = null;
  try {
    const body = await req.json();
    if (typeof body?.key === "string") key = body.key;
    if (typeof body?.correct === "boolean") correct = body.correct;
    if (typeof body?.clientId === "string" && body.clientId.length > 0 && body.clientId.length <= 64) {
      clientId = body.clientId;
    }
  } catch {
    // 400 ниже
  }
  if (!KEY_RE.test(key) || correct === null) {
    return NextResponse.json({ error: "Нужны key и correct" }, { status: 400 });
  }

  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);
  if (!programId) return NextResponse.json({ error: "Нет активного проекта" }, { status: 404 });

  if (clientId) {
    const { error: claimError } = await supabase
      .from("skill_log")
      .insert({ client_id: clientId, program_id: programId, item_key: key, correct });
    if (claimError) {
      if (claimError.code === "23505") return NextResponse.json({ duplicate: true });
      console.error("[api/skills/answer]", claimError.message);
      return NextResponse.json({ error: claimError.message }, { status: 500 });
    }
  }

  const { data: row } = await supabase
    .from("skill_progress")
    .select("answers_total, answers_correct, correct_streak")
    .eq("program_id", programId)
    .eq("item_key", key)
    .maybeSingle();
  const counters = applyAnswer(row ?? {}, correct);
  const { error } = await supabase.from("skill_progress").upsert({
    program_id: programId,
    item_key: key,
    ...counters,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.error("[api/skills/answer]", error.message);
    if (clientId) await supabase.from("skill_log").delete().eq("client_id", clientId);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(counters);
}
