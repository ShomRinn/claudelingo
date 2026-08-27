import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { buildDrillSeries } from "@/lib/morph/drill";
import type { FormWord } from "@/lib/morph/generate";

/** Подстановочный дрилл склонений: серия на один падеж из слов с морфологией. */
export async function GET(req: NextRequest) {
  const length = Math.min(Number(req.nextUrl.searchParams.get("length")) || 8, 10);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology")
    .not("morphology", "is", null);
  if (error) {
    console.error("[api/exercise/drill]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const series = buildDrillSeries((data ?? []) as FormWord[], length);
  return NextResponse.json({ series });
}
