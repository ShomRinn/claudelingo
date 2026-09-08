import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { publicUrl } from "@/lib/storage";
import { programCoveredKeys } from "@/lib/coverage";
import { doneLessonExercises } from "@/lib/lessonPool";
import { embeddedChapterTitle, topicOf } from "@/lib/cards";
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
        "id, lemma, ru, pos, morphology, example, audio_path, state, reps, due_at, answers_total, answers_correct, correct_streak, topic, chapter_id, program_id, chapter:chapters(title)",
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
  // отдаём весь словарь ученика: какие слова взять, решает планировщик —
  // новые входят по мере выучивания, а повторы не упираются в расписание
  const dueWords: DailyWord[] = learner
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
      answers_total: w.answers_total,
      answers_correct: w.answers_correct,
      correct_streak: w.correct_streak,
      due: new Date(w.due_at).getTime() <= now,
      // тема нужна сборщику сессии: новые слова вводятся блоками по теме
      topic: topicOf({ topic: w.topic, chapterTitle: embeddedChapterTitle(w.chapter) }),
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
