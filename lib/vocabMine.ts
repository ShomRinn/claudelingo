import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { complete } from "./llm";
import { MODELS } from "./config";
import { extractJson } from "./analyze";
import { langProfile, type TeachingLang } from "./langs";
import type { LessonContent } from "./lesson";

/**
 * Дожим лексики из теории урока: vocab-список покрывает лишь часть
 * введённых слов (приветствия, местоимения, вопросительные слова и
 * фразы оседали только в тексте). При прохождении главы модель
 * выписывает недостающие словарные единицы, и они попадают в словарь,
 * тренировки, озвучку и формы.
 */

export const minedVocabSchema = z.object({
  words: z
    .array(
      z.object({
        lt: z.string().min(1).max(60),
        ru: z.string().min(1).max(120),
        example: z.string().max(200).optional().nullable(),
      }),
    )
    .max(40),
});

export function buildVocabMineSystemPrompt(
  langCode: string | null | undefined,
  teaching: TeachingLang,
): string {
  const lang = langProfile(langCode);
  const tl = teaching === "ru" ? "русский" : "английский";
  return [
    `Ты — лексикограф ${lang.nameRuGen} языка. Тебе дают теорию одного урока и список слов, уже попавших в словарь ученика.`,
    "Выпиши ВСЕ содержательные лексические единицы, которые урок реально вводит, но которых нет в списке:",
    "- отдельные слова в словарной форме (местоимения, вопросительные слова, существительные, глаголы в инфинитиве, наречия, «да»/«нет»);",
    "- устойчивые фразы целиком (приветствия, прощания, вежливые формулы) — как одну единицу.",
    "НЕ включай: отдельные формы спряжения и склонения из таблиц (esu/esi/yra — это формы, в словарь идёт инфинитив), окончания и суффиксы, буквы и звуки, транслитерации, слова из уже имеющегося списка.",
    `Перевод ru — краткий, на ${tl}. example — короткий пример употребления в формате «фраза на ${lang.nameRu} — перевод» (возьми из теории или составь простой), можно опустить.`,
    'Верни СТРОГО один JSON-объект без markdown: {"words": [{"lt": "...", "ru": "...", "example": "..."}]}. Если добавить нечего — {"words": []}.',
  ].join("\n");
}

/** Дедуп и чистка ответа модели против уже существующих лемм. */
export function filterMinedWords(
  words: z.infer<typeof minedVocabSchema>["words"],
  existingLemmas: string[],
): z.infer<typeof minedVocabSchema>["words"] {
  const seen = new Set(existingLemmas.map((l) => l.trim().toLowerCase()));
  const out: typeof words = [];
  for (const w of words) {
    const key = w.lt.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...w, lt: w.lt.trim(), ru: w.ru.trim() });
    if (out.length >= 25) break;
  }
  return out;
}

/** Выжать недостающую лексику урока в словарь; возвращает число добавленных. */
export async function mineChapterVocab(
  supabase: SupabaseClient,
  chapterId: number,
): Promise<number> {
  const { data: lessonRow } = await supabase
    .from("lessons")
    .select("content, chapter:chapters(program_id)")
    .eq("chapter_id", chapterId)
    .maybeSingle();
  if (!lessonRow) return 0;
  const content = lessonRow.content as LessonContent;
  const theory =
    (content.theory ?? []).map((s) => s.text).join("\n\n") || (content.grammar ?? "");
  if (!theory.trim()) return 0;
  const chapterRef = lessonRow.chapter as
    | { program_id?: number }
    | { program_id?: number }[]
    | null;
  const programId = Array.isArray(chapterRef)
    ? chapterRef[0]?.program_id
    : chapterRef?.program_id;
  if (!programId) return 0;

  const [{ data: program }, { data: existing }] = await Promise.all([
    supabase.from("programs").select("lang, teaching_lang").eq("id", programId).maybeSingle(),
    supabase.from("words").select("lemma").eq("program_id", programId),
  ]);
  const existingLemmas = (existing ?? []).map((w: { lemma: string }) => w.lemma);

  const system = buildVocabMineSystemPrompt(
    program?.lang,
    program?.teaching_lang === "en" ? "en" : "ru",
  );
  const user = [
    `Уже в словаре: ${existingLemmas.join(", ") || "(пусто)"}`,
    "Теория урока:",
    theory,
  ].join("\n\n");

  let mined: z.infer<typeof minedVocabSchema>["words"] = [];
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt =
      attempt === 0
        ? user
        : `${user}\n\nТвой прошлый ответ не прошёл проверку формата: ${lastError}\nИсправь и верни корректный JSON.`;
    const raw = await complete({
      model: MODELS.generator,
      system,
      messages: [{ role: "user", content: prompt }],
      maxTokens: 3000,
    });
    try {
      mined = minedVocabSchema.parse(extractJson(raw)).words;
      break;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      if (attempt === 1) throw new Error(`Экстракция лексики: ${lastError.slice(0, 200)}`);
    }
  }

  const rows = filterMinedWords(mined, existingLemmas).map((w) => ({
    lemma: w.lt,
    ru: w.ru,
    example: w.example ?? null,
    chapter_id: chapterId,
    program_id: programId,
  }));
  if (rows.length === 0) return 0;
  const { error } = await supabase
    .from("words")
    .upsert(rows, { onConflict: "lemma,program_id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  console.log(`[vocab-mine] глава ${chapterId}: +${rows.length} слов из теории`);
  return rows.length;
}
