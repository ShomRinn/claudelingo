import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { publicUrl } from "@/lib/storage";
import { programCoveredKeys } from "@/lib/coverage";
import { doneLessonExercises } from "@/lib/lessonPool";
import type { DailyWord } from "@/lib/daily";

/**
 * Материалы «Тренировки дня» (шаг 53): due-слова, карточные ошибки и
 * словарь активного проекта. Сессию собирает клиент.
 */
export async function GET() {
  const supabase = getSupabase();
  const programId = await activeProgramId(supabase);
  const [{ data: words, error }, { data: mistakes }] = await Promise.all([
    supabase
      .from("words")
      .select(
        "id, lemma, ru, pos, morphology, example, audio_path, state, reps, due_at, chapter_id, program_id",
      )
      .eq("program_id", programId ?? 0),
    supabase
      .from("mistakes")
      .select("id, word_id, kind, source, payload")
      .eq("program_id", programId ?? 0)
      .is("cleared_at", null)
      .in("kind", ["lexical", "diacritic", "other"]),
  ]);
  if (error) {
    console.error("[api/daily]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const now = Date.now();
  const done = await doneChapterIds(supabase, programId);
  const learner = learnerWords(words ?? [], done, programId);
  const dueWords: DailyWord[] = learner
    .filter((w) => new Date(w.due_at).getTime() <= now)
    .map((w) => ({
      id: w.id,
      lemma: w.lemma,
      ru: w.ru,
      pos: w.pos,
      morphology: w.morphology,
      example: w.example,
      audioUrl: w.audio_path ? publicUrl("audio", w.audio_path) : null,
      state: w.state,
      reps: w.reps,
    }));

  return NextResponse.json({
    dueWords,
    coveredKeys: await programCoveredKeys(supabase, programId),
    lessonExercises: await doneLessonExercises(supabase, programId),
    mistakes: mistakes ?? [],
    dictionary: learner.flatMap((w) =>
      w.lemma.split("/").map((part: string) => part.trim()),
    ),
  });
}
