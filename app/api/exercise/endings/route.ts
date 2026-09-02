import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { programCoveredKeys } from "@/lib/coverage";
import { isFormKeyCovered } from "@/lib/morph/covered";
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
  const programId = await activeProgramId(supabase);
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology, state, chapter_id, program_id")
    .not("morphology", "is", null)
    .eq("program_id", programId ?? 0);
  if (error) {
    console.error("[api/exercise/endings]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // только слова пройденных глав и импортированных колод
  const done = await doneChapterIds(supabase, programId);
  const covered = new Set(await programCoveredKeys(supabase, programId));
  const words = learnerWords(data ?? [], done, programId) as unknown as (FormWord & { state: string })[];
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

  // окончания вне пройденной грамматики не спрашиваем
  const allowed = exercises.filter((e) => isFormKeyCovered(e.targetKey, covered));
  // interleaving: падежи чередуются, а не идут блоками
  return NextResponse.json({
    exercises: interleaveByCase(allowed, (e) => caseOf(e.targetKey)),
  });
}
