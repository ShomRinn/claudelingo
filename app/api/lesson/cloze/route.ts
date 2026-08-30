import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS, lessonGeneratorModel } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import { runLessonPipeline, validatorResponseSchema, type ValidationResult } from "@/lib/lesson";
import {
  blankWord,
  wordClozeListSchema,
  type LessonContentStored,
  type WordClozeCard,
} from "@/lib/wordCloze";

export const maxDuration = 300;

/**
 * Дозаработка cloze-предложений урока (шаг 48): Sonnet сочиняет 4–8
 * предложений по лексике урока, Haiku проверяет, кэш — в
 * lessons.content.cloze. Повторный вызов — мгновенно из кэша.
 */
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
  const { data: lessonRow } = await supabase
    .from("lessons")
    .select("id, content")
    .eq("chapter_id", chapterId)
    .maybeSingle();
  if (!lessonRow) {
    return NextResponse.json({ error: "У главы нет урока" }, { status: 404 });
  }
  const content = lessonRow.content as LessonContentStored;
  if (content.cloze && content.cloze.length > 0) {
    return NextResponse.json({ cloze: content.cloze, cached: true });
  }

  const { data: chapterRow } = await supabase
    .from("chapters")
    .select("position, program_id")
    .eq("id", chapterId)
    .maybeSingle();
  const { data: prior } = await supabase
    .from("chapters")
    .select("title")
    .eq("program_id", chapterRow?.program_id ?? 0)
    .lt("position", chapterRow?.position ?? 0)
    .order("position");
  const priorTopics = (prior ?? []).map((c) => c.title);

  const vocabList = content.vocab.map((v) => `${v.lt} (${v.ru})`).join(", ");
  const system = [
    "Ты — преподаватель литовского для взрослого русскоговорящего новичка.",
    'Составь cloze-предложения по словам урока и верни СТРОГО один JSON без markdown: {"cloze": [{"lt": "полное литовское предложение", "ru": "перевод", "target": "слово из предложения"}]}.',
    "",
    "Правила:",
    "- 4–8 предложений; каждое — короткое (4–8 слов), бытовое, контекст Вильнюса, ОРИГИНАЛЬНОЕ (не из примеров урока).",
    "- target — одно из слов урока В ТОЙ ФОРМЕ, в которой оно стоит в предложении.",
    "- Грамматика — только из теории урока и пройденных тем; лексика — слова урока + пройденное + служебный минимум.",
    "- Стандартная орфография с диакритикой букв, БЕЗ знаков ударения.",
  ].join("\n");
  const userPrompt = [
    `Слова урока: ${vocabList}`,
    priorTopics.length > 0
      ? `Пройденные темы: ${priorTopics.join("; ")}`
      : "Это самое начало курса.",
    "Составь cloze-предложения.",
  ].join("\n");

  async function generate(validationErrors?: string[]): Promise<{ cloze: WordClozeCard[] }> {
    const base = validationErrors?.length
      ? `${userPrompt}\n\nПредыдущий набор содержал ошибки:\n- ${validationErrors.join("\n- ")}\nСоставь заново без них.`
      : userPrompt;
    let lastError = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const prompt =
        attempt === 0
          ? base
          : `${base}\n\nТвой прошлый ответ не прошёл проверку формата: ${lastError}\nИсправь и верни корректный JSON.`;
      const raw = await complete({
        model: lessonGeneratorModel(),
        system,
        messages: [{ role: "user", content: prompt }],
        maxTokens: MAX_TOKENS.dialogue,
      });
      try {
        const parsed = wordClozeListSchema.parse(extractJson(raw));
        // target обязан находиться в предложении — иначе это ошибка формата
        const broken = parsed.cloze.find((c) => !blankWord(c.lt, c.target));
        if (broken) throw new Error(`target «${broken.target}» не найден в «${broken.lt}»`);
        return parsed;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
    throw new Error(`Модель не вернула валидные cloze: ${lastError.slice(0, 300)}`);
  }

  async function validate(set: { cloze: WordClozeCard[] }): Promise<ValidationResult> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = await complete({
        model: MODELS.validator,
        system: [
          "Ты — корректор литовского языка. Тебе дают cloze-предложения для новичка.",
          "Проверь литовский текст (грамматика, орфография, диакритика) и что target-слово стоит в предложении в корректной форме.",
          'Верни строго один JSON: {"ok": true} или {"ok": false, "errors": ["что не так и как правильно", ...]}.',
        ].join("\n"),
        messages: [{ role: "user", content: JSON.stringify(set) }],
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

  let cloze: WordClozeCard[];
  try {
    const result = await runLessonPipeline({
      generate: (errors) => generate(errors),
      validate,
    });
    cloze = result.lesson.cloze;
    console.log(
      `[cloze] глава ${chapterId}: ${cloze.length} предложений, validated=${result.validated}, регенераций=${result.regenerations}`,
    );
  } catch (e) {
    console.error("[api/lesson/cloze]", e instanceof Error ? e.message : "Модель недоступна");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Модель недоступна" },
      { status: 502 },
    );
  }

  const { error: updateError } = await supabase
    .from("lessons")
    .update({ content: { ...content, cloze } })
    .eq("id", lessonRow.id);
  if (updateError) {
    console.error("[api/lesson/cloze]", updateError.message);
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }
  return NextResponse.json({ cloze, cached: false });
}
