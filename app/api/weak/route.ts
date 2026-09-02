import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { publicUrl } from "@/lib/storage";
import { selectWeakWords, type WeakWordInput } from "@/lib/weakSpots";

/** Сессия «Слабые места»: недавние ошибки + низкая stability / высокая difficulty. */
export async function GET(req: NextRequest) {
  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit")) || 10, 20);
  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);

  const [{ data: words, error }, { data: mistakes }] = await Promise.all([
    supabase
      .from("words")
      .select(
        "id, lemma, ru, state, stability, difficulty, lapses, audio_path, chapter_id, program_id",
      )
      .eq("program_id", programId ?? 0),
    supabase
      .from("mistakes")
      .select("word_id")
      .eq("program_id", programId ?? 0)
      .is("cleared_at", null),
  ]);
  if (error) {
    console.error("[api/weak]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const mistakeWordIds = new Set(
    (mistakes ?? []).map((m) => m.word_id).filter((id): id is number => Boolean(id)),
  );
  const weak = selectWeakWords(
    learnerWords(words ?? [], await doneChapterIds(supabase, programId), programId).map(
      (w): WeakWordInput => ({
        ...w,
        audio_url: w.audio_path ? publicUrl("audio", w.audio_path) : null,
      }),
    ),
    mistakeWordIds,
    limit,
  );
  return NextResponse.json({ words: weak });
}
