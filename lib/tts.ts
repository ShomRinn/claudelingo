import { createHash } from "node:crypto";
import { TTS_MODEL } from "./config";
import { publicObjectExists, publicUrl, uploadObject } from "./storage";
import { getSupabase } from "./supabase";

export const AUDIO_BUCKET = "audio";

/** Леммы-пары «lietuvis / lietuvė» озвучиваются через паузу-запятую. */
export function speakableText(lemma: string): string {
  return lemma.replace(/\s*\/\s*/gu, ", ");
}

export function audioPath(prefix: "words" | "phrases", text: string): string {
  return `${prefix}/${createHash("sha256").update(text).digest("hex")}.mp3`;
}

/**
 * Гарантирует наличие озвучки в кэше: при промахе генерирует через
 * ElevenLabs и сохраняет в бакет. Бросает при недоступности сервисов.
 */
export async function ensureAudioCached(
  text: string,
  prefix: "words" | "phrases",
): Promise<{ url: string; path: string; cached: boolean }> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!apiKey || !voiceId) throw new Error("ElevenLabs env не настроен");

  const path = audioPath(prefix, text);
  const url = publicUrl(AUDIO_BUCKET, path);
  if (await publicObjectExists(AUDIO_BUCKET, path)) {
    return { url, path, cached: true };
  }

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
    throw new Error(`ElevenLabs недоступен (${detail.slice(0, 200)})`);
  }

  const audio = new Uint8Array(await res.arrayBuffer());
  await uploadObject(path, audio, "audio/mpeg", AUDIO_BUCKET);
  return { url, path, cached: false };
}

const PREGEN_PAUSE_MS = 1200;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Предгенерация озвучки урока: все слова + фразы сборки, последовательно
 * с паузой (уважая лимиты ElevenLabs). Вызывается fire-and-forget —
 * ошибки только логируются.
 */
export async function pregenerateLessonAudio(
  vocabLemmas: string[],
  phrases: string[],
): Promise<void> {
  const supabase = getSupabase();
  for (const lemma of vocabLemmas) {
    try {
      const { path, cached } = await ensureAudioCached(speakableText(lemma), "words");
      if (!cached) {
        await supabase.from("words").update({ audio_path: path }).eq("lemma", lemma);
        console.log(`[tts-pregen] слово: ${lemma}`);
        await sleep(PREGEN_PAUSE_MS);
      } else {
        // кэш есть, но путь мог быть не записан (слово озвучивалось фразой)
        await supabase
          .from("words")
          .update({ audio_path: path })
          .eq("lemma", lemma)
          .is("audio_path", null);
      }
    } catch (e) {
      console.error(`[tts-pregen] слово «${lemma}» не озвучено:`, e);
    }
  }
  for (const phrase of phrases) {
    try {
      const { cached } = await ensureAudioCached(phrase, "phrases");
      if (!cached) {
        console.log(`[tts-pregen] фраза: ${phrase.slice(0, 40)}`);
        await sleep(PREGEN_PAUSE_MS);
      }
    } catch (e) {
      console.error(`[tts-pregen] фраза не озвучена:`, e);
    }
  }
  console.log("[tts-pregen] готово");
}
