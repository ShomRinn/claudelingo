import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const dueOnly = req.nextUrl.searchParams.get("due") === "1";
  const supabase = getSupabase();

  let query = supabase
    .from("words")
    .select(
      "id, lemma, ru, example, audio_path, state, stability, difficulty, reps, lapses, due_at, last_review",
    )
    .order("due_at");
  if (dueOnly) {
    query = query.lte("due_at", new Date().toISOString());
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ words: data ?? [] });
}
