import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { buildDrillSeries } from "@/lib/morph/drill";
import type { FormWord } from "@/lib/morph/generate";

/** Подстановочный дрилл склонений: серия на один падеж из слов с морфологией. */
export async function GET(req: NextRequest) {
  const length = Math.min(Number(req.nextUrl.searchParams.get("length")) || 8, 10);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology, chapter_id")
    .not("morphology", "is", null);
  if (error) {
    console.error("[api/exercise/drill]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // только слова пройденных глав и импортированных колод
  const done = await doneChapterIds(supabase);
  const series = buildDrillSeries(learnerWords(data ?? [], done) as unknown as FormWord[], length);
  return NextResponse.json({ series });
}
