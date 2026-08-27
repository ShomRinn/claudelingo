import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { pickTransformTasks } from "@/lib/morph/transform";
import type { FormWord } from "@/lib/morph/generate";
import { caseOf, interleaveByCase } from "@/lib/morph/targeted";

/** Трансформационный дрилл: пары «из→в» из полных именных парадигм. */
export async function GET(req: NextRequest) {
  const count = Math.min(Number(req.nextUrl.searchParams.get("count")) || 10, 30);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology")
    .not("morphology", "is", null);
  if (error) {
    console.error("[api/exercise/transform]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // interleaving: целевые падежи чередуются, а не идут блоками
  return NextResponse.json({
    tasks: interleaveByCase(
      pickTransformTasks((data ?? []) as FormWord[], count),
      (t) => caseOf(t.toKey),
    ),
  });
}
