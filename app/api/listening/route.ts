import { NextResponse } from "next/server";
import { after } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS, TTS_VOICE_B } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import { runLessonPipeline, validatorResponseSchema, type ValidationResult } from "@/lib/lesson";
import {
  buildDialogueSystemPrompt,
  buildDialogueUserPrompt,
  dialogueContentSchema,
  dialogueVoices,
  type DialogueContent,
} from "@/lib/dialogue";
import { audioPath, pregenerateDialogueAudio, AUDIO_BUCKET } from "@/lib/tts";
import { publicObjectExists, publicUrl } from "@/lib/storage";

export const maxDuration = 300;

/** URL озвучки каждой реплики (null, если ещё не в кэше). */
async function lineAudioUrls(dialogue: DialogueContent): Promise<(string | null)[]> {
  const voices = dialogueVoices(dialogue.lines, TTS_VOICE_B);
  return Promise.all(
    dialogue.lines.map(async (line) => {
      const path = audioPath("phrases", line.lt, voices.get(line.speaker));
      return (await publicObjectExists(AUDIO_BUCKET, path))
        ? publicUrl(AUDIO_BUCKET, path)
        : null;
    }),
  );
}

/** Последний закэшированный диалог (или dialogue: null). */
export async function GET() {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("dialogues")
    .select("id, content, validated")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("[api/listening]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) return NextResponse.json({ dialogue: null });
  const dialogue = data.content as DialogueContent;
  return NextResponse.json({
    id: data.id,
    dialogue,
    validated: data.validated,
    lineAudio: await lineAudioUrls(dialogue),
    cached: true,
  });
}

async function generateDialogue(
  vocab: { lt: string; ru: string }[],
  validationErrors?: string[],
): Promise<DialogueContent> {
  const base = validationErrors?.length
    ? `${buildDialogueUserPrompt(vocab)}\n\nПредыдущая версия содержала ошибки в литовском:\n- ${validationErrors.join("\n- ")}\nСоставь диалог заново без этих ошибок.`
    : buildDialogueUserPrompt(vocab);
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt =
      attempt === 0
        ? base
        : `${base}\n\nТвой прошлый ответ не прошёл проверку формата: ${lastError}\nИсправь и верни корректный JSON.`;
    const raw = await complete({
      model: MODELS.generator,
      system: buildDialogueSystemPrompt(),
      messages: [{ role: "user", content: prompt }],
      maxTokens: MAX_TOKENS.dialogue,
    });
    try {
      return dialogueContentSchema.parse(extractJson(raw));
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`Модель не вернула валидный диалог: ${lastError}`);
}

async function validateDialogue(dialogue: DialogueContent): Promise<ValidationResult> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await complete({
      model: MODELS.validator,
      system:
        "Ты — корректор литовского языка. Тебе дают JSON диалога для аудирования.\n" +
        "Проверь ТОЛЬКО литовский текст реплик (lt): грамматика, орфография, диакритика (ą ę į ų ū č š ž ė).\n" +
        "Русский текст и методику НЕ оценивай. Мелкие вкусовые замечания не считай ошибками.\n" +
        'Верни строго один JSON-объект без markdown: {"ok": true} или {"ok": false, "errors": ["конкретная ошибка и как правильно", ...]}.',
      messages: [{ role: "user", content: JSON.stringify(dialogue) }],
      maxTokens: MAX_TOKENS.validate,
    });
    try {
      return validatorResponseSchema.parse(extractJson(raw));
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

/** Генерация нового диалога из лексики пройденных глав. */
export async function POST() {
  const supabase = getSupabase();
  const { data: doneChapters } = await supabase
    .from("chapters")
    .select("id")
    .eq("status", "done")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0);
  const chapterIds = (doneChapters ?? []).map((c) => c.id);
  if (chapterIds.length === 0) {
    return NextResponse.json(
      { error: "Сначала пройди хотя бы одну главу — диалог собирается из её слов." },
      { status: 400 },
    );
  }
  const { data: words } = await supabase
    .from("words")
    .select("lemma, ru")
    .in("chapter_id", chapterIds);
  const vocab = (words ?? []).map((w) => ({ lt: w.lemma, ru: w.ru }));
  if (vocab.length < 5) {
    return NextResponse.json(
      { error: "Слишком мало пройденных слов для диалога." },
      { status: 400 },
    );
  }

  let dialogue: DialogueContent;
  let validated: boolean;
  try {
    const result = await runLessonPipeline({
      generate: (errors) => generateDialogue(vocab, errors),
      validate: validateDialogue,
    });
    dialogue = result.lesson;
    validated = result.validated;
    console.log(
      `[listening] диалог: validated=${validated}, регенераций=${result.regenerations}`,
    );
  } catch (e) {
    console.error("[api/listening]", e instanceof Error ? e.message : "Модель недоступна");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Модель недоступна" },
      { status: 502 },
    );
  }

  const { data: inserted, error: insertError } = await supabase
    .from("dialogues")
    .insert({ content: dialogue, validated })
    .select("id")
    .single();
  if (insertError) {
    console.error("[api/listening]", insertError.message);
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  // озвучка реплик — после ответа, каждая своим голосом
  const voices = dialogueVoices(dialogue.lines, TTS_VOICE_B);
  after(() =>
    pregenerateDialogueAudio(
      dialogue.lines.map((l) => ({ lt: l.lt, voiceId: voices.get(l.speaker) })),
    ),
  );

  return NextResponse.json({
    id: inserted.id,
    dialogue,
    validated,
    lineAudio: await lineAudioUrls(dialogue),
    cached: false,
  });
}
