import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { pregenerateLessonAudio } from "@/lib/tts";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS, lessonGeneratorModel, ttsVoiceForLang } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import { langProfile, type LangProfile, type TeachingLang } from "@/lib/langs";
import {
  buildLessonSystemPrompt,
  buildLessonUserPrompt,
  buildValidatorSystemPrompt,
  filterNewLemmas,
  lessonContentSchema,
  runLessonPipeline,
  validatorResponseSchema,
  type LessonChapter,
  type LessonContent,
  type ValidationResult,
} from "@/lib/lesson";

export const maxDuration = 300;

/** Одна генерация урока: JSON-parse с одним retry (как в п.8). */
async function generateLesson(
  chapter: LessonChapter,
  priorTopics: string[],
  lang: LangProfile,
  teaching: TeachingLang,
  validationErrors?: string[],
): Promise<LessonContent> {
  const system = buildLessonSystemPrompt(lang, teaching);
  const base = validationErrors?.length
    ? `${buildLessonUserPrompt(chapter, priorTopics)}\n\nПредыдущая версия урока содержала языковые ошибки:\n- ${validationErrors.join("\n- ")}\nСоставь урок заново без этих ошибок.`
    : buildLessonUserPrompt(chapter, priorTopics);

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
      const parsed = lessonContentSchema.parse(extractJson(raw));
      // производный grammar: старые потребители теории читают одну строку
      return { ...parsed, grammar: parsed.theory.map((s) => s.text).join("\n\n") };
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new InvalidLessonError(lastError);
}

class InvalidLessonError extends Error {}

/** Проверка литовского Haiku-валидатором; один retry на невалидный JSON ответа. */
async function validateLesson(
  lesson: LessonContent,
  priorTopics: string[],
  lang: LangProfile,
  teaching: TeachingLang,
): Promise<ValidationResult> {
  const system = buildValidatorSystemPrompt(lang, teaching);
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await complete({
      model: MODELS.validator,
      system,
      messages: [{ role: "user", content: JSON.stringify({ ...lesson, priorTopics }) }],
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

  // пройденные ранее темы — потолок допустимой грамматики упражнений
  const { data: prior } = await supabase
    .from("chapters")
    .select("title")
    .eq("program_id", chapter.program_id)
    .lt("position", chapter.position)
    .order("position");
  const priorTopics = (prior ?? []).map((c) => c.title);

  const { data: cachedLesson } = await supabase
    .from("lessons")
    .select("content, validated")
    .eq("chapter_id", chapterId)
    .maybeSingle();
  const chapterInfo = {
    id: chapter.id,
    title: chapter.title,
    status: chapter.status as "new" | "generated" | "done",
  };

  if (cachedLesson) {
    return NextResponse.json({
      lesson: cachedLesson.content,
      validated: cachedLesson.validated,
      cached: true,
      chapter: chapterInfo,
    });
  }

  const { data: programRow } = await supabase
    .from("programs")
    .select("lang, teaching_lang")
    .eq("id", chapter.program_id)
    .maybeSingle();
  const lang = langProfile(programRow?.lang);
  const teaching: TeachingLang = programRow?.teaching_lang === "en" ? "en" : "ru";

  let lesson: LessonContent;
  let validated: boolean;
  try {
    const result = await runLessonPipeline({
      generate: (errors) => generateLesson(chapter, priorTopics, lang, teaching, errors),
      validate: (lesson) => validateLesson(lesson, priorTopics, lang, teaching),
    });
    lesson = result.lesson;
    validated = result.validated;
    console.log(
      `[lesson] глава ${chapterId}: validated=${validated}, регенераций=${result.regenerations}`,
    );
  } catch (e) {
    if (e instanceof InvalidLessonError) {
      return NextResponse.json(
        { error: `Модель не вернула валидный урок: ${e.message}` },
        { status: 422 },
      );
    }
    console.error("[api/lesson]", `Модель недоступна: ${e instanceof Error ? e.message : e}`);
    return NextResponse.json(
      { error: `Модель недоступна: ${e instanceof Error ? e.message : e}` },
      { status: 502 },
    );
  }

  const { error: insertError } = await supabase
    .from("lessons")
    .insert({ chapter_id: chapterId, content: lesson, validated });
  if (insertError) {
    // гонка двух вкладок: параллельная генерация успела первой (unique
    // по chapter_id) — отдаём её урок вместо «duplicate key»
    if (insertError.code === "23505") {
      const { data: winner } = await supabase
        .from("lessons")
        .select("content, validated")
        .eq("chapter_id", chapterId)
        .maybeSingle();
      if (winner) {
        return NextResponse.json({
          lesson: winner.content,
          validated: winner.validated,
          cached: true,
          chapter: chapterInfo,
        });
      }
    }
    console.error("[api/lesson]", insertError.message);
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  // Слова урока → словарь: дедуп лемм без учёта регистра против существующих,
  // затем upsert по lemma (конфликт — пропустить, на случай гонки);
  // srs_level=0 и due_at=now — дефолты схемы.
  const { data: existingWords } = await supabase
    .from("words")
    .select("lemma")
    .eq("program_id", chapter.program_id);
  const rows = filterNewLemmas(
    lesson.vocab,
    (existingWords ?? []).map((w) => w.lemma),
  ).map((v) => ({
    lemma: v.lt,
    ru: v.ru,
    example: v.example,
    chapter_id: chapterId,
    program_id: chapter.program_id,
  }));
  const { error: wordsError } =
    rows.length === 0
      ? { error: null }
      : await supabase
          .from("words")
          .upsert(rows, { onConflict: "lemma,program_id", ignoreDuplicates: true });
  const { error: statusError } = wordsError
    ? { error: null }
    : await supabase
        .from("chapters")
        .update({ status: "generated" })
        .eq("id", chapterId)
        .neq("status", "done");
  if (wordsError || statusError) {
    // урок без слов оставлять нельзя — снимаем кэш, чтобы повтор был полным
    await supabase.from("lessons").delete().eq("chapter_id", chapterId);
    console.error("[api/lesson]", (wordsError ?? statusError)!.message);
    return NextResponse.json(
      { error: (wordsError ?? statusError)!.message },
      { status: 500 },
    );
  }

  // предгенерация озвучки: не блокирует ответ (выполняется после него)
  const lemmas = lesson.vocab.map((v) => v.lt);
  const phrases = lesson.exercises
    .filter((e) => e.type === "assemble")
    .map((e) => e.lt);
  after(() =>
    pregenerateLessonAudio(lemmas, phrases, {
      programId: chapter.program_id,
      ...ttsVoiceForLang(programRow?.lang),
    }),
  );

  return NextResponse.json({ lesson, validated, cached: false, chapter: chapterInfo });
}
