import { createHash } from "node:crypto";
import { TTS_MODEL } from "./config";
import { publicObjectExists, publicUrl, uploadObject } from "./storage";
import { getSupabase } from "./supabase";

export const AUDIO_BUCKET = "audio";

/** Леммы-пары «lietuvis / lietuvė» озвучиваются через паузу-запятую. */
export function speakableText(lemma: string): string {
  return lemma.replace(/\s*\/\s*/gu, ", ");
}

/**
 * voiceId (и язык при недефолтном голосе) участвуют в ключе, только когда
 * заданы — существующий литовский кэш и реплики Sarah не инвалидируются.
 */
export function audioPath(
  prefix: "words" | "phrases",
  text: string,
  voiceId?: string,
  languageCode?: string,
): string {
  const key =
    voiceId && languageCode
      ? `${voiceId}|${languageCode}|${text}`
      : voiceId
        ? `${voiceId}|${text}`
        : text;
  return `${prefix}/${createHash("sha256").update(key).digest("hex")}.mp3`;
}

/** Ошибка ElevenLabs; retryable — временная (429/5xx/сеть), имеет смысл повторить. */
export class TtsError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Остаток квоты символов из заголовков ответа ElevenLabs (xi-character-*). */
function logQuotaHeaders(headers: Headers): void {
  const quota: string[] = [];
  headers.forEach((value, name) => {
    if (/character|quota/i.test(name)) quota.push(`${name}=${value}`);
  });
  if (quota.length > 0) console.log(`[tts] квота: ${quota.join(", ")}`);
}

/** Один запрос к ElevenLabs; бросает TtsError с признаком retryable. */
async function generateSpeech(
  text: string,
  voiceOverride?: string,
  languageCode?: string,
): Promise<Uint8Array> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = voiceOverride ?? process.env.ELEVENLABS_VOICE_ID;
  if (!apiKey || !voiceId) throw new TtsError("ElevenLabs env не настроен", false);

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: TTS_MODEL,
        // короткое слово мультиязычная модель может прочитать не тем языком
        ...(languageCode ? { language_code: languageCode } : {}),
      }),
    },
  ).catch(() => null);
  if (!res) throw new TtsError("ElevenLabs недоступен (нет ответа)", true);
  logQuotaHeaders(res.headers);
  if (!res.ok) {
    const detail = `${res.status}: ${await res.text().catch(() => "")}`;
    throw new TtsError(
      `ElevenLabs недоступен (${detail.slice(0, 200)})`,
      isRetryableStatus(res.status),
    );
  }
  return new Uint8Array(await res.arrayBuffer());
}

export const RETRY_BASE_MS = 2000;

/**
 * Экспоненциальный ретрай временных ошибок TTS: паузы base, 2×base, 4×base…
 * retries=0 — один запрос без повторов (интерактивный режим).
 */
export async function withTtsRetries<T>(
  fn: () => Promise<T>,
  opts: { retries: number; baseMs?: number; sleepFn?: (ms: number) => Promise<void> },
): Promise<T> {
  const { retries, baseMs = RETRY_BASE_MS, sleepFn = sleep } = opts;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const retryable = e instanceof TtsError && e.retryable;
      if (!retryable || attempt >= retries) throw e;
      const pause = baseMs * 2 ** attempt;
      console.warn(`[tts] временная ошибка, повтор через ${pause} мс: ${(e as Error).message}`);
      await sleepFn(pause);
    }
  }
}

/**
 * Гарантирует наличие озвучки в кэше: при промахе генерирует через
 * ElevenLabs (с retries повторами на 429/5xx) и сохраняет в бакет.
 * Бросает при недоступности сервисов.
 */
export async function ensureAudioCached(
  text: string,
  prefix: "words" | "phrases",
  retries = 0,
  voiceId?: string,
  languageCode?: string,
): Promise<{ url: string; path: string; cached: boolean }> {
  const path = audioPath(prefix, text, voiceId, languageCode);
  const url = publicUrl(AUDIO_BUCKET, path);
  if (await publicObjectExists(AUDIO_BUCKET, path)) {
    return { url, path, cached: true };
  }

  const audio = await withTtsRetries(() => generateSpeech(text, voiceId, languageCode), {
    retries,
  });
  await uploadObject(path, audio, "audio/mpeg", AUDIO_BUCKET);
  return { url, path, cached: false };
}

const PREGEN_PAUSE_MS = 1200;
const PREGEN_RETRIES = 3;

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
  opts: { programId?: number; voiceId?: string; languageCode?: string } = {},
): Promise<void> {
  const supabase = getSupabase();
  for (const lemma of vocabLemmas) {
    try {
      const { path, cached } = await ensureAudioCached(
        speakableText(lemma),
        "words",
        PREGEN_RETRIES,
        opts.voiceId,
        opts.languageCode,
      );
      // леммы уникальны в рамках проекта — чужие программы не задеваем
      let update = supabase.from("words").update({ audio_path: path }).eq("lemma", lemma);
      if (opts.programId) update = update.eq("program_id", opts.programId);
      if (!cached) {
        await update;
        console.log(`[tts-pregen] слово: ${lemma}`);
        await sleep(PREGEN_PAUSE_MS);
      } else {
        // кэш есть, но путь мог быть не записан (слово озвучивалось фразой)
        await update.is("audio_path", null);
      }
    } catch (e) {
      console.error(`[tts-pregen] слово «${lemma}» не озвучено:`, e);
    }
  }
  for (const phrase of phrases) {
    try {
      const { cached } = await ensureAudioCached(
        phrase,
        "phrases",
        PREGEN_RETRIES,
        opts.voiceId,
        opts.languageCode,
      );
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

/** Предгенерация озвучки реплик диалога (каждая своим голосом). */
export async function pregenerateDialogueAudio(
  lines: { lt: string; voiceId?: string }[],
): Promise<void> {
  for (const line of lines) {
    try {
      const { cached } = await ensureAudioCached(
        line.lt,
        "phrases",
        PREGEN_RETRIES,
        line.voiceId,
      );
      if (!cached) {
        console.log(`[tts-pregen] реплика: ${line.lt.slice(0, 40)}`);
        await sleep(PREGEN_PAUSE_MS);
      }
    } catch (e) {
      console.error(`[tts-pregen] реплика не озвучена:`, e);
    }
  }
  console.log("[tts-pregen] диалог готов");
}
