import { NextResponse, type NextRequest } from "next/server";

export const maxDuration = 60;

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

/**
 * Распознавание речи для shadowing: аудио с микрофона → ElevenLabs
 * Scribe (единственная модель с официальным литовским) → транскрипт.
 */
export async function POST(req: NextRequest) {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    console.error("[api/stt]", "ElevenLabs env не настроен");
    return NextResponse.json({ error: "ElevenLabs env не настроен" }, { status: 502 });
  }

  let file: File | null = null;
  try {
    const form = await req.formData();
    const entry = form.get("file");
    if (entry instanceof File) file = entry;
  } catch {
    // 400 ниже
  }
  if (!file || file.size === 0) {
    return NextResponse.json({ error: "Нужен файл аудио (поле file)" }, { status: 400 });
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Аудио слишком большое (до 5 МБ)" }, { status: 400 });
  }

  const upstream = new FormData();
  upstream.append("model_id", "scribe_v1");
  upstream.append("language_code", "lt");
  upstream.append("file", file, file.name || "speech.webm");

  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: upstream,
  }).catch(() => null);
  if (!res || !res.ok) {
    const detail = res ? `${res.status}: ${await res.text().catch(() => "")}` : "нет ответа";
    console.error("[api/stt]", `Распознавание недоступно (${detail.slice(0, 200)})`);
    return NextResponse.json(
      { error: `Распознавание недоступно (${detail.slice(0, 200)})` },
      { status: 502 },
    );
  }

  const body = await res.json().catch(() => null);
  const transcript = typeof body?.text === "string" ? body.text.trim() : "";
  if (!transcript) {
    console.error("[api/stt]", "Не удалось разобрать речь");
    return NextResponse.json({ error: "Не удалось разобрать речь" }, { status: 502 });
  }
  return NextResponse.json({ transcript });
}
