import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { applyAnswer } from "@/lib/learned";

/**
 * Ответ в тренажёре (марафон): растит серию и точность слова, но НЕ трогает
 * расписание повторений — марафон гоняет по пройденному, а не переносит
 * интервалы. Благодаря этому «весь день в марафоне» тоже двигает статус
 * «выучено», хотя календарь при этом не сдвинулся.
 */
export async function POST(req: NextRequest) {
  let wordId = 0;
  let correct: boolean | null = null;
  try {
    const body = await req.json();
    wordId = Number(body?.wordId) || 0;
    if (typeof body?.correct === "boolean") correct = body.correct;
  } catch {
    // 400 ниже
  }
  if (!wordId || correct === null) {
    return NextResponse.json({ error: "Нужны wordId и correct" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: word } = await supabase
    .from("words")
    .select("id, answers_total, answers_correct, correct_streak")
    .eq("id", wordId)
    .maybeSingle();
  if (!word) {
    return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
  }

  const counters = applyAnswer(word, correct);
  const { error } = await supabase.from("words").update(counters).eq("id", wordId);
  if (error) {
    console.error("[api/practice]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(counters);
}
