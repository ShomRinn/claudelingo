import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { pickEndingExercises } from "@/lib/morph/ending";
import type { FormWord } from "@/lib/morph/generate";
import { caseOf, interleaveByCase } from "@/lib/morph/targeted";

/**
 * Тренировка «заполни окончание»: слова с морфологией, изучаемые —
 * в приоритете, добор новыми.
 */
export async function GET(req: NextRequest) {
  const count = Math.min(Number(req.nextUrl.searchParams.get("count")) || 10, 30);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology, state")
    .not("morphology", "is", null);
  if (error) {
    console.error("[api/exercise/endings]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const words = (data ?? []) as (FormWord & { state: string })[];
  const started = words.filter((w) => w.state !== "new");
  // добор новыми — из последних добавленных (свежие главы в приоритете)
  const fresh = words
    .filter((w) => w.state === "new")
    .sort((a, b) => b.id - a.id)
    .slice(0, 16);
  let exercises = pickEndingExercises(started, count);
  if (exercises.length < count) {
    const seen = new Set(exercises.map((e) => `${e.wordId}:${e.targetKey}`));
    exercises = [
      ...exercises,
      ...pickEndingExercises(fresh, count - exercises.length).filter(
        (e) => !seen.has(`${e.wordId}:${e.targetKey}`),
      ),
    ];
  }

  // interleaving: падежи чередуются, а не идут блоками
  return NextResponse.json({
    exercises: interleaveByCase(exercises, (e) => caseOf(e.targetKey)),
  });
}
