import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { publicUrl } from "@/lib/storage";
import { AUDIO_BUCKET } from "@/lib/tts";
import { buildDictationPool, extractAssemblePhrases } from "@/lib/dictation";

/**
 * Материал диктанта: слова и фразы сборки пройденных (done) глав.
 * Возвращает перемешанную сессию и словарь для правила диакритики.
 */
export async function GET() {
  const supabase = getSupabase();
  const { data: doneChapters, error } = await supabase
    .from("chapters")
    .select("id")
    .eq("status", "done");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const chapterIds = (doneChapters ?? []).map((c) => c.id);
  if (chapterIds.length === 0) {
    return NextResponse.json({ items: [], dictionary: [], stats: { chapters: 0 } });
  }

  const [{ data: words }, { data: lessons }, { data: allWords }] = await Promise.all([
    supabase
      .from("words")
      .select("id, lemma, ru, audio_path")
      .in("chapter_id", chapterIds),
    supabase.from("lessons").select("content").in("chapter_id", chapterIds),
    supabase.from("words").select("lemma"),
  ]);

  const items = buildDictationPool(
    (words ?? []).map((w) => ({
      wordId: w.id,
      lt: w.lemma,
      ru: w.ru,
      audioUrl: w.audio_path ? publicUrl(AUDIO_BUCKET, w.audio_path) : null,
    })),
    (lessons ?? []).flatMap((l) => extractAssemblePhrases(l.content)),
  );

  return NextResponse.json({
    items,
    // пары «lietuvis / lietuvė» — отдельные единицы для правила диакритики
    dictionary: (allWords ?? []).flatMap((w) =>
      (w.lemma as string).split("/").map((part) => part.trim()),
    ),
    stats: { chapters: chapterIds.length },
  });
}
