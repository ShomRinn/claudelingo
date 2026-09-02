import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { programCoveredKeys } from "@/lib/coverage";
import { buildDrillSeries } from "@/lib/morph/drill";
import type { FormWord } from "@/lib/morph/generate";

/** Подстановочный дрилл склонений: серия на один падеж из слов с морфологией. */
export async function GET(req: NextRequest) {
  const length = Math.min(Number(req.nextUrl.searchParams.get("length")) || 8, 10);
  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology, chapter_id, program_id")
    .not("morphology", "is", null)
    .eq("program_id", programId ?? 0);
  if (error) {
    console.error("[api/exercise/drill]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // только слова пройденных глав и импортированных колод
  const done = await doneChapterIds(supabase, programId);
  const covered = new Set(await programCoveredKeys(supabase, programId));
  const series = buildDrillSeries(
    learnerWords(data ?? [], done, programId) as unknown as FormWord[],
    length,
    Math.random,
    covered,
  );
  return NextResponse.json({ series });
}
