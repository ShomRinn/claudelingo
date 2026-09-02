import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { audioPath, ensureAudioCached, speakableText } from "@/lib/tts";
import { fillWordMorphology } from "@/lib/morph/fillWord";
import { mineChapterVocab } from "@/lib/vocabMine";
import { ttsVoiceForLang } from "@/lib/config";
import { langProfile } from "@/lib/langs";

// глава помечается мгновенно, дальше её слова получают озвучку и формы
export const maxDuration = 120;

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
    .select("id, program_id")
    .maybeSingle();
  if (error) {
    console.error("[api/chapter/done]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: `Глава ${chapterId} не найдена` }, { status: 404 });
  }

  // сначала дожимаем лексику из теории урока (приветствия, местоимения,
  // вопросительные слова, фразы) — она тоже пойдёт в словарь и получит
  // ниже озвучку и формы; сбой экстракции главе пройденной быть не мешает
  try {
    await mineChapterVocab(supabase, chapterId);
  } catch (e) {
    console.error("[api/chapter/done] экстракция лексики:", e instanceof Error ? e.message : e);
  }

  // слова пройденной главы сразу получают озвучку (диктанты со звуком)
  // и формы склонения/спряжения (дриллы на окончания в тренировках);
  // сбой любого из этапов главе пройденной быть не мешает
  const [{ data: words }, { data: program }] = await Promise.all([
    supabase
      .from("words")
      .select("id, lemma, ru, audio_path, morphology")
      .eq("chapter_id", chapterId),
    supabase.from("programs").select("lang").eq("id", data.program_id).maybeSingle(),
  ]);
  const list = words ?? [];
  const voice = ttsVoiceForLang(program?.lang);

  // последовательно с ретраем: параллельный залп по 30+ слов бьётся об
  // лимиты ElevenLabs и оставляет половину слов без озвучки
  const audioTargets = list.filter((w) => !w.audio_path);
  let audioOkCount = 0;
  for (const w of audioTargets) {
    try {
      const text = speakableText(w.lemma);
      await ensureAudioCached(text, "words", 1, voice.voiceId, voice.languageCode);
      await supabase
        .from("words")
        .update({ audio_path: audioPath("words", text, voice.voiceId, voice.languageCode) })
        .eq("id", w.id);
      audioOkCount++;
    } catch (e) {
      console.error(`[api/chapter/done] озвучка «${w.lemma}»:`, e instanceof Error ? e.message : e);
    }
  }

  // падежные формы — литовская механика; другим языкам дриллы не строим
  const morphTargets = langProfile(program?.lang).hasMorphology
    ? list.filter((w) => !w.morphology)
    : [];
  const morphResults = await Promise.allSettled(
    morphTargets.map((w) => fillWordMorphology(supabase, w)),
  );

  if (audioTargets.length > 0 || morphTargets.length > 0) {
    const audioOk = audioOkCount;
    const morphOk = morphResults.filter(
      (r) => r.status === "fulfilled" && r.value.status !== "rejected",
    ).length;
    console.log(
      `[api/chapter/done] глава ${chapterId}: озвучка ${audioOk}/${audioTargets.length}, формы ${morphOk}/${morphTargets.length}`,
    );
  }

  return new NextResponse(null, { status: 204 });
}
