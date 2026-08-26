import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { TTS_MODEL } from "@/lib/config";
import { publicObjectExists, publicUrl, uploadObject } from "@/lib/storage";

export const maxDuration = 60;

const AUDIO_BUCKET = "audio";

function audioPath(prefix: "words" | "phrases", text: string): string {
  return `${prefix}/${createHash("sha256").update(text).digest("hex")}.mp3`;
}

/**
 * Озвучка слова (?wordId=) или произвольной фразы (?text= — для диктантов).
 * Кэш в публичном бакете audio: повторный вызов не дёргает ElevenLabs.
 */
export async function GET(req: NextRequest) {
  const wordId = Number(req.nextUrl.searchParams.get("wordId")) || 0;
  const phrase = req.nextUrl.searchParams.get("text")?.trim() ?? "";
  if (!wordId && !phrase) {
    return NextResponse.json({ error: "Нужен ?wordId= или ?text=" }, { status: 400 });
  }
  if (phrase.length > 300) {
    return NextResponse.json({ error: "Фраза слишком длинная (до 300 символов)" }, { status: 400 });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!apiKey || !voiceId) {
    return NextResponse.json({ error: "ElevenLabs env не настроен" }, { status: 500 });
  }

  const supabase = getSupabase();
  let text = phrase;
  if (wordId) {
    const { data: word } = await supabase
      .from("words")
      .select("lemma")
      .eq("id", wordId)
      .maybeSingle();
    if (!word) {
      return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
    }
    // леммы-пары «lietuvis / lietuvė» озвучиваем через паузу-запятую
    text = word.lemma.replace(/\s*\/\s*/gu, ", ");
  }

  const path = audioPath(wordId ? "words" : "phrases", text);
  const url = publicUrl(AUDIO_BUCKET, path);

  if (await publicObjectExists(AUDIO_BUCKET, path)) {
    console.log(`[tts] кэш: ${path}`);
    return NextResponse.json({ url, cached: true });
  }

  console.log(`[tts] генерация: ${path}`);
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ text, model_id: TTS_MODEL }),
    },
  ).catch(() => null);
  if (!res || !res.ok) {
    const detail = res ? `${res.status}: ${await res.text().catch(() => "")}` : "нет ответа";
    return NextResponse.json(
      { error: `ElevenLabs недоступен (${detail.slice(0, 200)})` },
      { status: 502 },
    );
  }

  const audio = new Uint8Array(await res.arrayBuffer());
  try {
    await uploadObject(path, audio, "audio/mpeg", AUDIO_BUCKET);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Storage недоступен" },
      { status: 502 },
    );
  }

  if (wordId) {
    await supabase.from("words").update({ audio_path: path }).eq("id", wordId);
  }

  return NextResponse.json({ url, cached: false });
}
