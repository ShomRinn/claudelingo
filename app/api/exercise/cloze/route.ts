import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { programCoveredKeys } from "@/lib/coverage";
import { isFormKeyCovered } from "@/lib/morph/covered";
import { pickClozeTasks } from "@/lib/morph/cloze";
import type { FormWord } from "@/lib/morph/generate";
import { interleaveByCase } from "@/lib/morph/targeted";

/** Cloze на управление падежом: предлоги и глаголы + слова с морфологией. */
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
    console.error("[api/exercise/cloze]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const covered = new Set(await programCoveredKeys(supabase, programId));
  const tasks = pickClozeTasks(
    learnerWords(data ?? [], await doneChapterIds(supabase, programId), programId) as unknown as FormWord[],
    count,
  ).filter((t) => isFormKeyCovered(t.targetKey, covered));
  // interleaving: падежи конструкций чередуются, а не идут блоками
  return NextResponse.json({ tasks: interleaveByCase(tasks, (t) => t.template.caseKey) });
}
