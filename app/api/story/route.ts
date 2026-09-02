import { NextResponse } from "next/server";
import { after } from "next/server";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase";
import { activeProgramId } from "@/lib/activeProgram";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import { runLessonPipeline, validatorResponseSchema, type ValidationResult } from "@/lib/lesson";
import { knownRatio, storyContentSchema, type StoryContent } from "@/lib/story";
import { pregenerateDialogueAudio } from "@/lib/tts";

export const maxDuration = 300;

const MIN_KNOWN_RATIO = 0.6;

/** Последняя история из кэша. */
export async function GET() {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("stories")
    .select("id, content, validated")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error("[api/story]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) return NextResponse.json({ story: null });
  return NextResponse.json({
    id: data.id,
    story: data.content as StoryContent,
    validated: data.validated,
    cached: true,
  });
}

/** Новая история из пройденной лексики (валидатор + кодовая доля лексики). */
export async function POST() {
  const supabase = getSupabase();
  const { data: doneChapters } = await supabase
    .from("chapters")
    .select("id, title")
    .eq("status", "done")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0);
  const chapterIds = (doneChapters ?? []).map((c) => c.id);
  if (chapterIds.length === 0) {
    return NextResponse.json(
      { error: "Сначала пройди хотя бы одну главу — история собирается из её слов." },
      { status: 400 },
    );
  }
  const { data: allWords } = await supabase
    .from("words")
    .select("lemma, ru, morphology")
    .eq("program_id", (await activeProgramId(supabase)) ?? 0);
  const { data: doneWords } = await supabase
    .from("words")
    .select("lemma, ru")
    .in("chapter_id", chapterIds);
  const vocab = (doneWords ?? []).map((w) => `${w.lemma} (${w.ru})`).join(", ");

  const system = [
    "Ты — преподаватель литовского для взрослого русскоговорящего новичка (A1).",
    'Напиши КОРОТКУЮ историю на литовском и верни СТРОГО один JSON без markdown: {"title": "название по-русски", "paragraphs": [{"lt": "абзац", "ru": "перевод"}], "questions": [{"question": "...", "options": [4 варианта], "correct": индекс}]}.',
    "",
    "Требования:",
    "- Целься в 80–110 слов литовского текста суммарно (меньше 50 или больше 140 — брак), 2–4 коротких абзаца. Перед ответом пересчитай слова.",
    "- Лексика — ПРЕИМУЩЕСТВЕННО из списка изученных слов; допускается служебный минимум и несколько прозрачных слов. Грамматика — только пройденные темы.",
    "- Сюжет простой и живой, контекст Вильнюса. Настоящее время, если прошедшее не пройдено.",
    "- 2–3 вопроса на ПОНИМАНИЕ по-русски, ровно один верный вариант, ответ следует из текста.",
    "- Стандартная орфография с диакритикой букв, БЕЗ знаков ударения.",
  ].join("\n");
  const userPrompt = [
    `Изученные слова: ${vocab}`,
    `Пройденные темы: ${(doneChapters ?? []).map((c) => c.title).join("; ")}`,
    "Напиши историю.",
  ].join("\n");

  const wordsForRatio = (allWords ?? []) as {
    lemma: string;
    morphology: Record<string, string> | null;
  }[];

  async function generate(validationErrors?: string[]): Promise<StoryContent> {
    const base = validationErrors?.length
      ? `${userPrompt}\n\nПредыдущая версия содержала ошибки:\n- ${validationErrors.join("\n- ")}\nНапиши заново без них.`
      : userPrompt;
    let lastError = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      const prompt =
        attempt === 0
          ? base
          : `${base}\n\nТвой прошлый ответ не прошёл проверку: ${lastError}\nИсправь ровно это и верни корректный JSON.`;
      const raw = await complete({
        model: MODELS.generator,
        system,
        messages: [{ role: "user", content: prompt }],
        maxTokens: MAX_TOKENS.lesson,
      });
      try {
        const parsed = storyContentSchema.parse(extractJson(raw));
        // кодовая проверка доли изученной лексики (шаг 55)
        const text = parsed.paragraphs.map((p) => p.lt).join(" ");
        const ratio = knownRatio(text, wordsForRatio);
        if (ratio < MIN_KNOWN_RATIO) {
          throw new Error(
            `слишком много незнакомой лексики: знакомо только ${Math.round(ratio * 100)}% слов`,
          );
        }
        return parsed;
      } catch (e) {
        // человекочитаемый фидбек вместо JSON-дампа ZodError — модель
        // должна понять, что чинить, а не разбирать issues-массив
        lastError =
          e instanceof z.ZodError
            ? e.issues.map((i) => i.message).join("; ")
            : e instanceof Error
              ? e.message
              : String(e);
        console.error(`[api/story] попытка ${attempt + 1} отклонена: ${lastError}`);
      }
    }
    throw new Error(`Модель не вернула валидную историю: ${lastError.slice(0, 300)}`);
  }

  async function validate(story: StoryContent): Promise<ValidationResult> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = await complete({
        model: MODELS.validator,
        system: [
          "Ты — корректор литовского языка. Тебе дают историю для новичка с переводами.",
          "Проверь литовский текст: грамматика, орфография, диакритика; и что ответы на вопросы действительно следуют из текста.",
          'Верни строго один JSON: {"ok": true} или {"ok": false, "errors": ["что не так и как правильно", ...]}.',
        ].join("\n"),
        messages: [{ role: "user", content: JSON.stringify(story) }],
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

  let story: StoryContent;
  let validated: boolean;
  try {
    const result = await runLessonPipeline({ generate: (e) => generate(e), validate });
    story = result.lesson;
    validated = result.validated;
    console.log(
      `[story] validated=${validated}, регенераций=${result.regenerations}, слов=${story.paragraphs.map((p) => p.lt).join(" ").split(/\s+/).length}`,
    );
  } catch (e) {
    console.error("[api/story]", e instanceof Error ? e.message : "Модель недоступна");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Модель недоступна" },
      { status: 502 },
    );
  }

  const { data: inserted, error: insertError } = await supabase
    .from("stories")
    .insert({ content: story, validated })
    .select("id")
    .single();
  if (insertError) {
    console.error("[api/story]", insertError.message);
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  // озвучка абзацев — в фоне, для будущего прослушивания
  after(() =>
    pregenerateDialogueAudio(story.paragraphs.map((p) => ({ lt: p.lt }))),
  );

  return NextResponse.json({ id: inserted.id, story, validated, cached: false });
}
