import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { pickClozeTasks } from "@/lib/morph/cloze";
import type { FormWord } from "@/lib/morph/generate";

/** Cloze на управление падежом: предлоги и глаголы + слова с морфологией. */
export async function GET(req: NextRequest) {
  const count = Math.min(Number(req.nextUrl.searchParams.get("count")) || 10, 30);
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology")
    .not("morphology", "is", null);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({
    tasks: pickClozeTasks((data ?? []) as FormWord[], count),
  });
}
