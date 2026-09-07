import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { complete } from "./llm";
import { MODELS } from "./config";
import { extractJson } from "./analyze";
import { langProfile, type TeachingLang } from "./langs";
import { blankLemmaForm, splitExample } from "./wordCloze";

/**
 * Примеры употребления для слов, пришедших списком (импортированные
 * колоды): без примера слово живёт в вакууме — недоступны задания с
 * пропуском, а после ошибки нечего показать. Слово в примере ставится в
 * СЛОВАРНОЙ форме: пропуск не должен требовать падежа, который ученик
 * ещё не проходил.
 */

export const wordExamplesSchema = z.object({
  examples: z
    .array(
      z.object({
        lt: z.string().min(1).max(60),
        sentence: z.string().min(4).max(120),
        ru: z.string().min(2).max(160),
      }),
    )
    .max(40),
});

export function buildExamplesSystemPrompt(
  langCode: string | null | undefined,
  teaching: TeachingLang,
): string {
  const lang = langProfile(langCode);
  const tl = teaching === "ru" ? "русский" : "английский";
  return [
    `Ты — преподаватель ${lang.nameRuGen} языка для начинающих. Тебе дают список слов ученика.`,
    "Для КАЖДОГО слова придумай одно короткое предложение уровня A1 (3–6 слов), в котором это слово реально употреблено.",
    `Жёсткие правила:`,
    `- слово должно стоять в предложении ТОЧНО в той словарной форме, в какой оно дано (без склонения и спряжения) — предложение строй так, чтобы это было естественно;`,
    `- остальная лексика — простейшая бытовая (${lang.serviceWords} и подобное), контекст — ${lang.contextRu};`,
    lang.diacritics ? `- обязательная диакритика: ${lang.diacritics};` : "",
    lang.extraNoteRu ? `- ${lang.extraNoteRu}` : "",
    `- ru — перевод предложения на ${tl};`,
    "- никаких пояснений и грамматических терминов, только предложение и перевод.",
    'Верни СТРОГО один JSON без markdown: {"examples": [{"lt": "исходное слово", "sentence": "предложение", "ru": "перевод"}]}.',
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Пример пригоден, только если в предложении реально находится слово:
 * иначе задание с пропуском по нему построить нельзя.
 */
export function usableExample(sentence: string, ru: string, lemma: string): string | null {
  const example = `${sentence.trim()} — ${ru.trim()}`;
  const split = splitExample(example);
  if (!split) return null;
  return blankLemmaForm(split.lt, lemma) ? example : null;
}

type WordRow = { id: number; lemma: string; ru: string };

/** Одна пачка: примеры для слов, которые пришли на вход. */
export async function generateExamplesFor(
  words: WordRow[],
  langCode: string | null | undefined,
  teaching: TeachingLang,
): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (words.length === 0) return out;
  const raw = await complete({
    model: MODELS.generator,
    system: buildExamplesSystemPrompt(langCode, teaching),
    messages: [
      {
        role: "user",
        content: words.map((w) => `${w.lemma} — ${w.ru}`).join("\n"),
      },
    ],
    maxTokens: 3000,
  });
  const parsed = wordExamplesSchema.parse(extractJson(raw)).examples;
  for (const item of parsed) {
    const word = words.find(
      (w) => w.lemma.trim().toLowerCase() === item.lt.trim().toLowerCase(),
    );
    if (!word) continue;
    const example = usableExample(item.sentence, item.ru, word.lemma);
    if (example) out.set(word.id, example);
  }
  return out;
}

export const EXAMPLES_BATCH = 12;

/**
 * Добить примеры словам активной программы, у которых их нет.
 * Возвращает, скольким словам пример проставлен.
 */
export async function fillMissingExamples(
  supabase: SupabaseClient,
  programId: number,
  limit = 60,
): Promise<{ filled: number; attempted: number }> {
  const [{ data: words }, { data: program }] = await Promise.all([
    supabase
      .from("words")
      .select("id, lemma, ru")
      .eq("program_id", programId)
      .is("example", null)
      .order("id")
      .limit(limit),
    supabase.from("programs").select("lang, teaching_lang").eq("id", programId).maybeSingle(),
  ]);
  const list = (words ?? []) as WordRow[];
  const teaching: TeachingLang = program?.teaching_lang === "en" ? "en" : "ru";

  let filled = 0;
  for (let i = 0; i < list.length; i += EXAMPLES_BATCH) {
    const batch = list.slice(i, i + EXAMPLES_BATCH);
    let examples: Map<number, string>;
    try {
      examples = await generateExamplesFor(batch, program?.lang, teaching);
    } catch (e) {
      console.error("[word-examples]", e instanceof Error ? e.message : e);
      continue;
    }
    for (const [id, example] of examples) {
      const { error } = await supabase.from("words").update({ example }).eq("id", id);
      if (!error) filled++;
    }
  }
  return { filled, attempted: list.length };
}
