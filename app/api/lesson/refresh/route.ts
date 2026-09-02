import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { langProfile, type TeachingLang } from "@/lib/langs";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS, lessonGeneratorModel } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import {
  buildRefreshSystemPrompt,
  buildRefreshUserPrompt,
  buildValidatorSystemPrompt,
  exercisesOnlySchema,
  runLessonPipeline,
  validatorResponseSchema,
  type LessonContent,
  type ValidationResult,
} from "@/lib/lesson";

export const maxDuration = 300;

type ExercisesOnly = { exercises: LessonContent["exercises"] };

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
  const { data: chapter } = await supabase
    .from("chapters")
    .select("id, title, grammar, vocab_theme, status, position, program_id")
    .eq("id", chapterId)
    .maybeSingle();
  if (!chapter) {
    return NextResponse.json({ error: `Глава ${chapterId} не найдена` }, { status: 404 });
  }
  if (chapter.status !== "done") {
    return NextResponse.json(
      { error: "Свежие упражнения — только для пройденной главы" },
      { status: 409 },
    );
  }

  const { data: lessonRow } = await supabase
    .from("lessons")
    .select("id, content")
    .eq("chapter_id", chapterId)
    .maybeSingle();
  if (!lessonRow) {
    return NextResponse.json({ error: "У главы нет урока" }, { status: 404 });
  }
  const oldContent = lessonRow.content as LessonContent;

  // пройденные ранее темы — потолок допустимой грамматики упражнений
  const { data: prior } = await supabase
    .from("chapters")
    .select("title")
    .eq("program_id", chapter.program_id)
    .lt("position", chapter.position)
    .order("position");
  const priorTopics = (prior ?? []).map((c) => c.title);

  const { data: programRow } = await supabase
    .from("programs")
    .select("lang, teaching_lang")
    .eq("id", chapter.program_id)
    .maybeSingle();
  const lang = langProfile(programRow?.lang);
  const teaching: TeachingLang = programRow?.teaching_lang === "en" ? "en" : "ru";

  const system = buildRefreshSystemPrompt(lang, teaching);
  const userPrompt = buildRefreshUserPrompt({
    chapter,
    vocab: oldContent.vocab,
    oldExercises: oldContent.exercises,
    priorTopics,
  });

  async function generateExercises(validationErrors?: string[]): Promise<ExercisesOnly> {
    const base = validationErrors?.length
      ? `${userPrompt}\n\nПредыдущий набор содержал языковые ошибки:\n- ${validationErrors.join("\n- ")}\nСоставь набор заново без этих ошибок.`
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
        maxTokens: MAX_TOKENS.lesson,
      });
      try {
        return exercisesOnlySchema.parse(extractJson(raw));
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
    throw new InvalidExercisesError(lastError);
  }

  async function validateExercises(set: ExercisesOnly): Promise<ValidationResult> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = await complete({
        model: MODELS.validator,
        system: buildValidatorSystemPrompt(lang, teaching),
        // теория и пройденные темы — чтобы валидатор ловил конструкции вне программы
        messages: [
          {
            role: "user",
            content: JSON.stringify({
              grammar: oldContent.grammar,
              priorTopics,
              exercises: set.exercises,
            }),
          },
        ],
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

  let fresh: ExercisesOnly;
  let validated: boolean;
  try {
    const result = await runLessonPipeline({
      generate: generateExercises,
      validate: validateExercises,
    });
    fresh = result.lesson;
    validated = result.validated;
    console.log(
      `[lesson] refresh глава ${chapterId}: validated=${validated}, регенераций=${result.regenerations}`,
    );
  } catch (e) {
    if (e instanceof InvalidExercisesError) {
      return NextResponse.json(
        { error: `Модель не вернула валидный набор: ${e.message}` },
        { status: 422 },
      );
    }
    console.error("[api/lesson/refresh]", `Модель недоступна: ${e instanceof Error ? e.message : e}`);
    return NextResponse.json(
      { error: `Модель недоступна: ${e instanceof Error ? e.message : e}` },
      { status: 502 },
    );
  }

  // теория и слова прежние — заменяются только упражнения; words не трогаем
  const newContent: LessonContent = { ...oldContent, exercises: fresh.exercises };
  const { error: updateError } = await supabase
    .from("lessons")
    .update({ content: newContent, validated })
    .eq("id", lessonRow.id);
  if (updateError) {
    console.error("[api/lesson/refresh]", updateError.message);
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({ lesson: newContent, validated });
}

class InvalidExercisesError extends Error {}
