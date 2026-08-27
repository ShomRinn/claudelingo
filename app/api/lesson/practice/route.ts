import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { publicUrl } from "@/lib/storage";
import { buildLessonPractice, type PracticeWord } from "@/lib/lessonPractice";
import type { LessonContent } from "@/lib/lesson";

/**
 * Практика урока: ~25 заданий большинства типов на материале главы.
 * Каждый вызов собирает свежий набор (кодогенерация бесплатна).
 */
export async function GET(req: NextRequest) {
  const chapterId = Number(req.nextUrl.searchParams.get("chapterId")) || 0;
  if (!chapterId) {
    return NextResponse.json({ error: "Нужен chapterId" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: lessonRow } = await supabase
    .from("lessons")
    .select("content")
    .eq("chapter_id", chapterId)
    .maybeSingle();
  if (!lessonRow) {
    return NextResponse.json({ error: "Сначала открой урок этой главы" }, { status: 404 });
  }
  const lesson = lessonRow.content as LessonContent;

  const { data: allWords, error } = await supabase
    .from("words")
    .select("id, lemma, ru, pos, morphology, audio_path");
  if (error) {
    console.error("[api/lesson/practice]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // слова главы ищем по леммам vocab: слово могло быть привязано к более
  // ранней главе (дедуп по лемме) — материал урока от этого не беднеет
  const byLemma = new Map(
    (allWords ?? []).map((w) => [w.lemma.trim().toLowerCase(), w]),
  );
  const words: PracticeWord[] = lesson.vocab
    .map((v) => byLemma.get(v.lt.trim().toLowerCase()))
    .filter((w): w is NonNullable<typeof w> => Boolean(w))
    .map((w) => ({
      id: w.id,
      lemma: w.lemma,
      ru: w.ru,
      pos: w.pos,
      morphology: w.morphology,
      audioUrl: w.audio_path ? publicUrl("audio", w.audio_path) : null,
    }));

  return NextResponse.json({
    items: buildLessonPractice(lesson, words),
    // словарь для правила «диакритика меняет слово» на клиенте
    dictionary: (allWords ?? []).flatMap((w) =>
      w.lemma.split("/").map((part: string) => part.trim()),
    ),
  });
}
