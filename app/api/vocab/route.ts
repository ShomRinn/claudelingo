import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";

/** Выучено = стабильность от месяца в state review. */
const LEARNED_STABILITY_DAYS = 30;

export async function GET(req: NextRequest) {
  const dueOnly = req.nextUrl.searchParams.get("due") === "1";
  const supabase = getSupabase();

  const { data, error } = await supabase
    .from("words")
    .select(
      "id, lemma, ru, example, audio_path, state, stability, difficulty, reps, lapses, due_at, last_review",
    )
    .order("due_at");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const all = data ?? [];
  const now = Date.now();
  const isLearned = (w: (typeof all)[number]) =>
    w.state === "review" && (w.stability ?? 0) >= LEARNED_STABILITY_DAYS;
  const due = all.filter((w) => new Date(w.due_at).getTime() <= now);

  const stats = {
    total: all.length,
    learned: all.filter(isLearned).length,
    inProgress: all.filter((w) => w.state !== "new" && !isLearned(w)).length,
    due: due.length,
  };

  return NextResponse.json({ words: dueOnly ? due : all, stats });
}
