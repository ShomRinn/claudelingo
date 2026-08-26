import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { TTS_MODEL } from "@/lib/config";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const wordId = Number(req.nextUrl.searchParams.get("wordId")) || 0;
  if (!wordId) {
    return NextResponse.json({ error: "Нужен ?wordId=" }, { status: 400 });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!apiKey || !voiceId) {
    return NextResponse.json({ error: "ElevenLabs env не настроен" }, { status: 500 });
  }

  const supabase = getSupabase();
  const { data: word } = await supabase
    .from("words")
    .select("lemma")
    .eq("id", wordId)
    .maybeSingle();
  if (!word) {
    return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
  }

  // леммы-пары «lietuvis / lietuvė» озвучиваем через паузу-запятую
  const text = word.lemma.replace(/\s*\/\s*/gu, ", ");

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

  const audio = await res.arrayBuffer();
  return new NextResponse(audio, {
    headers: { "Content-Type": "audio/mpeg" },
  });
}
