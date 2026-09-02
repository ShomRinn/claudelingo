import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { TTS_VOICE_B, ttsVoiceForLang } from "@/lib/config";
import { activeProgramId } from "@/lib/activeProgram";
import { audioPath, ensureAudioCached, speakableText } from "@/lib/tts";

export const maxDuration = 60;

/**
 * Озвучка слова (?wordId=) или произвольной фразы (?text= — для диктантов
 * и диалогов; &voice=B — второй голос реплик).
 * Кэш в публичном бакете audio: повторный вызов не дёргает ElevenLabs.
 */
export async function GET(req: NextRequest) {
  const wordId = Number(req.nextUrl.searchParams.get("wordId")) || 0;
  const phrase = req.nextUrl.searchParams.get("text")?.trim() ?? "";
  // второй голос — только для фраз: словарные карточки всегда основным
  const voiceId =
    !wordId && req.nextUrl.searchParams.get("voice") === "B" ? TTS_VOICE_B : undefined;
  if (!wordId && !phrase) {
    return NextResponse.json({ error: "Нужен ?wordId= или ?text=" }, { status: 400 });
  }
  if (phrase.length > 300) {
    return NextResponse.json({ error: "Фраза слишком длинная (до 300 символов)" }, { status: 400 });
  }

  const supabase = getSupabase();
  let text = phrase;
  let langVoice: { voiceId?: string; languageCode?: string } = {};
  if (wordId) {
    const { data: word } = await supabase
      .from("words")
      .select("lemma, program_id, program:programs(lang)")
      .eq("id", wordId)
      .maybeSingle();
    if (!word) {
      return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
    }
    text = speakableText(word.lemma);
    const program = word.program as { lang?: string } | { lang?: string }[] | null;
    const lang = Array.isArray(program) ? program[0]?.lang : program?.lang;
    langVoice = ttsVoiceForLang(lang);
  } else {
    // фразы тренировок — на языке активного проекта
    const programId = await activeProgramId(supabase);
    if (programId) {
      const { data: program } = await supabase
        .from("programs")
        .select("lang")
        .eq("id", programId)
        .maybeSingle();
      langVoice = ttsVoiceForLang(program?.lang);
    }
  }

  const finalVoice = voiceId ?? langVoice.voiceId;
  const prefix = wordId ? "words" : "phrases";
  try {
    const { url, cached } = await ensureAudioCached(
      text,
      prefix,
      0,
      finalVoice,
      langVoice.languageCode,
    );
    console.log(
      `[tts] ${cached ? "кэш" : "генерация"}: ${audioPath(prefix, text, finalVoice, langVoice.languageCode)}`,
    );
    // и при попадании в кэш тоже: файл мог быть создан до записи пути в БД
    if (wordId) {
      await supabase
        .from("words")
        .update({ audio_path: audioPath(prefix, text, finalVoice, langVoice.languageCode) })
        .eq("id", wordId);
    }
    return NextResponse.json({ url, cached });
  } catch (e) {
    console.error("[api/tts]", e instanceof Error ? e.message : "Озвучка недоступна");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Озвучка недоступна" },
      { status: 502 },
    );
  }
}
