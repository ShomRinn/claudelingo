import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { publicObjectExists, publicUrl } from "@/lib/storage";
import { AUDIO_BUCKET, audioPath } from "@/lib/tts";
import { buildDictationPool, extractAssemblePhrases } from "@/lib/dictation";

/**
 * Материал диктанта: слова и фразы сборки пройденных (done) глав.
 * ?kind=phrases — только фразы (обратный диктант), с audioUrl при
 * наличии озвучки в кэше (генерацию не запускаем).
 * Возвращает перемешанную сессию и словарь для правила диакритики.
 */
export async function GET(req: NextRequest) {
  const phrasesOnly = req.nextUrl.searchParams.get("kind") === "phrases";
  const supabase = getSupabase();
  const { data: doneChapters, error } = await supabase
    .from("chapters")
    .select("id")
    .eq("status", "done")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0);
  if (error) {
    console.error("[api/dictation]", error.message);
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
    supabase
      .from("words")
      .select("lemma")
      .eq("program_id", (await activeProgramId(supabase)) ?? 0),
  ]);

  const items = buildDictationPool(
    phrasesOnly
      ? []
      : (words ?? []).map((w) => ({
          wordId: w.id,
          lt: w.lemma,
          ru: w.ru,
          audioUrl: w.audio_path ? publicUrl(AUDIO_BUCKET, w.audio_path) : null,
        })),
    (lessons ?? []).flatMap((l) => extractAssemblePhrases(l.content)),
  );

  if (phrasesOnly) {
    // озвучка только из кэша: HEAD в бакет, промах — без звука
    await Promise.all(
      items.map(async (item) => {
        if (item.kind !== "phrase") return;
        const path = audioPath("phrases", item.lt);
        item.audioUrl = (await publicObjectExists(AUDIO_BUCKET, path))
          ? publicUrl(AUDIO_BUCKET, path)
          : null;
      }),
    );
  }

  return NextResponse.json({
    items,
    // пары «lietuvis / lietuvė» — отдельные единицы для правила диакритики
    dictionary: (allWords ?? []).flatMap((w) =>
      (w.lemma as string).split("/").map((part) => part.trim()),
    ),
    stats: { chapters: chapterIds.length },
  });
}
