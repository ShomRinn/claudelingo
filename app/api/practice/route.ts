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
  let clientId: string | null = null;
  try {
    const body = await req.json();
    wordId = Number(body?.wordId) || 0;
    if (typeof body?.correct === "boolean") correct = body.correct;
    if (typeof body?.clientId === "string" && body.clientId.length > 0 && body.clientId.length <= 64) {
      clientId = body.clientId;
    }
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

  // повтор из очереди с тем же clientId — уже засчитан, второй раз не считаем
  if (clientId) {
    const { error: claimError } = await supabase
      .from("practice_log")
      .insert({ client_id: clientId, word_id: wordId, correct });
    if (claimError) {
      if (claimError.code === "23505") return NextResponse.json({ duplicate: true });
      console.error("[api/practice]", claimError.message);
      return NextResponse.json({ error: claimError.message }, { status: 500 });
    }
  }

  const counters = applyAnswer(word, correct);
  const { error } = await supabase.from("words").update(counters).eq("id", wordId);
  if (error) {
    console.error("[api/practice]", error.message);
    if (clientId) await supabase.from("practice_log").delete().eq("client_id", clientId);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json(counters);
}
