import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { pickFormExercises, type FormWord } from "@/lib/morph/generate";

/**
 * Тренировка «выбери форму»: упражнения из слов пользователя с
 * заполненной морфологией. Изучаемые слова — в приоритете, добор новыми.
 */
export async function GET(req: NextRequest) {
  const count = Math.min(Number(req.nextUrl.searchParams.get("count")) || 10, 30);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology, state")
    .not("morphology", "is", null);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const words = (data ?? []) as (FormWord & { state: string })[];
  const started = words.filter((w) => w.state !== "new");
  const fresh = words.filter((w) => w.state === "new");
  let exercises = pickFormExercises(started, count);
  if (exercises.length < count) {
    const seen = new Set(exercises.map((e) => `${e.wordId}:${e.targetKey}`));
    exercises = [
      ...exercises,
      ...pickFormExercises(fresh, count - exercises.length).filter(
        (e) => !seen.has(`${e.wordId}:${e.targetKey}`),
      ),
    ];
  }

  return NextResponse.json({ exercises });
}
