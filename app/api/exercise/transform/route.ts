import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { programCoveredKeys } from "@/lib/coverage";
import { isFormKeyCovered } from "@/lib/morph/covered";
import { pickTransformTasks } from "@/lib/morph/transform";
import type { FormWord } from "@/lib/morph/generate";
import { caseOf, interleaveByCase } from "@/lib/morph/targeted";

/** Трансформационный дрилл: пары «из→в» из полных именных парадигм. */
export async function GET(req: NextRequest) {
  const count = Math.min(Number(req.nextUrl.searchParams.get("count")) || 10, 30);
  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology, chapter_id, program_id")
    .not("morphology", "is", null)
    .eq("program_id", programId ?? 0);
  if (error) {
    console.error("[api/exercise/transform]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const covered = new Set(await programCoveredKeys(supabase, programId));
  const tasks = pickTransformTasks(
    learnerWords(data ?? [], await doneChapterIds(supabase, programId), programId) as unknown as FormWord[],
    count,
  ).filter((t) => isFormKeyCovered(t.fromKey, covered) && isFormKeyCovered(t.toKey, covered));
  // interleaving: целевые падежи чередуются, а не идут блоками
  return NextResponse.json({ tasks: interleaveByCase(tasks, (t) => caseOf(t.toKey)) });
}
