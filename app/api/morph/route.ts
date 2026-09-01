import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { doneChapterIds, learnerWords } from "@/lib/learnerWords";
import { complete } from "@/lib/llm";
import { MAX_TOKENS, MODELS } from "@/lib/config";
import { extractJson } from "@/lib/analyze";
import { validatorResponseSchema } from "@/lib/lesson";
import {
  buildMorphSystemPrompt,
  buildMorphUserPrompt,
  buildMorphValidatorSystemPrompt,
  morphResponseSchema,
  paradigmForPos,
  type MorphResponse,
} from "@/lib/morph/fill";
import type { Paradigm, Pos } from "@/lib/morph/types";

export const maxDuration = 120;

const MAX_REGENERATIONS = 2;

/**
 * Без параметров — слова без морфологии (фронт заполняет по одному).
 * ?wordId= — карточка слова с парадигмой для таблицы склонения.
 */
export async function GET(req: NextRequest) {
  const supabase = getSupabase();
  const wordId = Number(req.nextUrl.searchParams.get("wordId")) || 0;
  if (wordId) {
    const { data: word, error } = await supabase
      .from("words")
      .select("id, lemma, ru, pos, morphology, stability")
      .eq("id", wordId)
      .maybeSingle();
    if (error) {
      console.error("[api/morph]", error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!word) {
      return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
    }
    return NextResponse.json({ word });
  }

  const { data, error } = await supabase
    .from("words")
    .select("id, lemma, chapter_id")
    .is("morphology", null)
    .order("id");
  if (error) {
    console.error("[api/morph]", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // формы заполняем только словам, доступным ученику (пройденные главы)
  const pending = learnerWords(data ?? [], await doneChapterIds(supabase)).map(
    ({ id, lemma }) => ({ id, lemma }),
  );
  return NextResponse.json({ pending });
}

async function generateMorph(
  lemma: string,
  ru: string,
  validationErrors?: string[],
): Promise<MorphResponse> {
  const base = validationErrors?.length
    ? `${buildMorphUserPrompt(lemma, ru)}\n\nПредыдущая парадигма содержала ошибки:\n- ${validationErrors.join("\n- ")}\nСоставь заново без этих ошибок.`
    : buildMorphUserPrompt(lemma, ru);
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt =
      attempt === 0
        ? base
        : `${base}\n\nТвой прошлый ответ не прошёл проверку формата: ${lastError}\nИсправь и верни корректный JSON.`;
    const raw = await complete({
      model: MODELS.generator,
      system: buildMorphSystemPrompt(),
      messages: [{ role: "user", content: prompt }],
      maxTokens: MAX_TOKENS.validate,
    });
    try {
      const parsed = morphResponseSchema.parse(extractJson(raw));
      paradigmForPos(parsed.pos, parsed.forms); // строгая схема — тоже формат
      return parsed;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`Модель не вернула парадигму по схеме: ${lastError.slice(0, 300)}`);
}

async function validateMorph(
  lemma: string,
  pos: Pos,
  forms: Record<string, string>,
): Promise<{ ok: boolean; errors: string[] }> {
  if (Object.keys(forms).length === 0) return { ok: true, errors: [] };
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await complete({
      model: MODELS.validator,
      system: buildMorphValidatorSystemPrompt(),
      messages: [
        { role: "user", content: JSON.stringify({ lemma, pos, forms }) },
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

/** Заполнить парадигму одного слова: {wordId}. Пишем только validated. */
export async function POST(req: NextRequest) {
  let wordId = 0;
  try {
    const body = await req.json();
    wordId = Number(body?.wordId) || 0;
  } catch {
    // 400 ниже
  }
  if (!wordId) {
    return NextResponse.json({ error: "Нужен wordId" }, { status: 400 });
  }

  const supabase = getSupabase();
  const { data: word } = await supabase
    .from("words")
    .select("id, lemma, ru, morphology")
    .eq("id", wordId)
    .maybeSingle();
  if (!word) {
    return NextResponse.json({ error: `Слово ${wordId} не найдено` }, { status: 404 });
  }
  if (word.morphology) {
    return NextResponse.json({ pos: null, forms: word.morphology, cached: true });
  }

  let pos: Pos;
  let paradigm: Paradigm;
  try {
    let response = await generateMorph(word.lemma, word.ru);
    let verdict = await validateMorph(word.lemma, response.pos, response.forms);
    let regenerations = 0;
    while (!verdict.ok && regenerations < MAX_REGENERATIONS) {
      regenerations++;
      response = await generateMorph(word.lemma, word.ru, verdict.errors);
      verdict = await validateMorph(word.lemma, response.pos, response.forms);
    }
    console.log(
      `[morph] ${word.lemma}: pos=${response.pos}, ok=${verdict.ok}, регенераций=${regenerations}`,
    );
    if (!verdict.ok) {
      // дриллы строятся на формах — неподтверждённое не пишем
      return NextResponse.json(
        { error: `Валидатор не подтвердил формы: ${verdict.errors.join("; ").slice(0, 300)}` },
        { status: 422 },
      );
    }
    pos = response.pos;
    paradigm = paradigmForPos(response.pos, response.forms);
  } catch (e) {
    console.error("[api/morph]", e instanceof Error ? e.message : "Модель недоступна");
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Модель недоступна" },
      { status: 502 },
    );
  }

  const { error: updateError } = await supabase
    .from("words")
    .update({ pos, morphology: paradigm })
    .eq("id", wordId);
  if (updateError) {
    console.error("[api/morph]", updateError.message);
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }
  return NextResponse.json({ pos, forms: paradigm, cached: false });
}
