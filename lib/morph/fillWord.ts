import type { SupabaseClient } from "@supabase/supabase-js";
import { complete } from "../llm";
import { MAX_TOKENS, MODELS } from "../config";
import { extractJson } from "../analyze";
import { validatorResponseSchema } from "../lesson";
import {
  buildMorphSystemPrompt,
  buildMorphUserPrompt,
  buildMorphValidatorSystemPrompt,
  morphResponseSchema,
  paradigmForPos,
  type MorphResponse,
} from "./fill";
import type { Pos } from "./types";

/**
 * Заполнение парадигмы слова моделью с валидатором (общая логика
 * /api/morph и авто-заполнения при прохождении главы). Пишем только
 * подтверждённые формы.
 */

const MAX_REGENERATIONS = 2;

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
      messages: [{ role: "user", content: JSON.stringify({ lemma, pos, forms }) }],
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

export type FillOutcome =
  | { status: "cached"; forms: Record<string, string> }
  | { status: "filled"; pos: Pos; forms: Record<string, string> }
  | { status: "rejected"; errors: string[] };

/** Сгенерировать, проверить и записать формы слова. Ошибки — throw. */
export async function fillWordMorphology(
  supabase: SupabaseClient,
  word: { id: number; lemma: string; ru: string; morphology: unknown },
): Promise<FillOutcome> {
  if (word.morphology) {
    return { status: "cached", forms: word.morphology as Record<string, string> };
  }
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
    return { status: "rejected", errors: verdict.errors };
  }
  const paradigm = paradigmForPos(response.pos, response.forms);
  const { error } = await supabase
    .from("words")
    .update({ pos: response.pos, morphology: paradigm })
    .eq("id", word.id);
  if (error) throw new Error(error.message);
  return { status: "filled", pos: response.pos, forms: paradigm };
}
