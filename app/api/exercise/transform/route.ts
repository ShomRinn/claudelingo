import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { pickTransformTasks } from "@/lib/morph/transform";
import type { FormWord } from "@/lib/morph/generate";
import { caseOf, interleaveByCase } from "@/lib/morph/targeted";

/** Трансформационный дрилл: пары «из→в» из полных именных парадигм. */
export async function GET(req: NextRequest) {
  const count = Math.min(Number(req.nextUrl.searchParams.get("count")) || 10, 30);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology, chapter_id")
    .not("morphology", "is", null);
  if (error) {
    console.error("[api/exercise/transform]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // interleaving: целевые падежи чередуются, а не идут блоками
  return NextResponse.json({
    tasks: interleaveByCase(
      pickTransformTasks(learnerWords(data ?? [], await doneChapterIds(supabase)) as unknown as FormWord[], count),
      (t) => caseOf(t.toKey),
    ),
  });
}
