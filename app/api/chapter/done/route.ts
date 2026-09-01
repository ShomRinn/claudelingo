import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { audioPath, ensureAudioCached, speakableText } from "@/lib/tts";

// глава помечается мгновенно, дальше озвучиваются её слова (до ~8 штук)
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  let chapterId = 0;
  try {
    const body = await req.json();
    chapterId = Number(body?.chapterId) || 0;
  } catch {
    // 400 ниже
  }
  if (!chapterId) {
    return NextResponse.json({ error: "Нужен chapterId" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("chapters")
    .update({ status: "done" })
    .eq("id", chapterId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[api/chapter/done]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: `Глава ${chapterId} не найдена` }, { status: 404 });
  }

  // слова пройденной главы сразу получают озвучку: диктанты в тренировках
  // будут со звуком; ошибка озвучки главу пройденной быть не мешает
  const { data: words } = await supabase
    .from("words")
    .select("id, lemma")
    .eq("chapter_id", chapterId)
    .is("audio_path", null);
  if (words && words.length > 0) {
    const results = await Promise.allSettled(
      words.map(async (w: { id: number; lemma: string }) => {
        const text = speakableText(w.lemma);
        await ensureAudioCached(text, "words", 0);
        await supabase
          .from("words")
          .update({ audio_path: audioPath("words", text) })
          .eq("id", w.id);
      }),
    );
    const ok = results.filter((r) => r.status === "fulfilled").length;
    console.log(`[api/chapter/done] озвучка слов главы ${chapterId}: ${ok}/${words.length}`);
  }

  return new NextResponse(null, { status: 204 });
}
