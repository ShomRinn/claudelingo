import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { publicUrl } from "@/lib/storage";
import { buildLessonPractice, type PracticeWord } from "@/lib/lessonPractice";
import { coveredGrammarKeys } from "@/lib/morph/covered";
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
    .select("id, lemma, ru, pos, morphology, audio_path")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0);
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

  // грамматика, пройденная к этой главе: СТРОГО оглавление программы
  // (названия и grammar-списки глав с позицией не выше текущей). Текст
  // теории не подмешиваем: вскользь-упоминание («во множественном числе
  // jie/jos») ложно открывало формы, которых ученик не проходил.
  const { data: chapters } = await supabase
    .from("chapters")
    .select("id, position, title, grammar")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0);
  const position = (chapters ?? []).find((c) => c.id === chapterId)?.position ?? 0;
  const coverageText = (chapters ?? [])
    .filter((c) => c.position <= position)
    .map((c) => `${c.title} ${(c.grammar ?? []).join(" ")}`)
    .join("\n");

  return NextResponse.json({
    items: buildLessonPractice(lesson, words, Math.random, coveredGrammarKeys(coverageText)),
    // словарь для правила «диакритика меняет слово» на клиенте
    dictionary: (allWords ?? []).flatMap((w) =>
      w.lemma.split("/").map((part: string) => part.trim()),
    ),
  });
}
