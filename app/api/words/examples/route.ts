import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { fillMissingExamples } from "@/lib/wordExamples";

export const maxDuration = 300;

/**
 * Добить примеры употребления словам активного проекта (импортированные
 * колоды приходят голым списком). Идемпотентно: слова с примером не трогаются.
 */
export async function POST(req: NextRequest) {
  let limit = 60;
  try {
    const body = await req.json();
    if (Number(body?.limit) > 0) limit = Math.min(Number(body.limit), 200);
  } catch {
    // тело необязательно
  }
  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);
  if (!programId) {
    return NextResponse.json({ error: "Нет активного проекта" }, { status: 400 });
  }
  try {
    const result = await fillMissingExamples(supabase, programId, limit);
    console.log(`[api/words/examples] примеры: ${result.filled}/${result.attempted}`);
    return NextResponse.json(result);
  } catch (e) {
    console.error("[api/words/examples]", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Модель недоступна" },
      { status: 502 },
    );
  }
}
