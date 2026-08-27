import { z } from "zod";
import { buildKnownForms, ltTokens } from "./mining";

/**
 * Истории (шаг 55): короткий текст ~80–110 слов из пройденной лексики,
 * параллельный перевод по абзацам, вопросы на понимание. Жёсткие рамки
 * схемы шире цели (50–140), чтобы недобор пары слов не выбрасывал
 * оплаченную генерацию.
 */

export const storyContentSchema = z
  .object({
    title: z.string().min(3),
    paragraphs: z
      .array(
        z.object({
          lt: z.string().min(20),
          ru: z.string().min(10),
        }),
      )
      .min(2)
      .max(5),
    questions: z
      .array(
        z
          .object({
            question: z.string().min(5),
            options: z.array(z.string().min(1)).length(4),
            correct: z.number().int().min(0).max(3),
          })
          .refine((q) => new Set(q.options).size === 4, {
            message: "варианты ответа должны быть различны",
          }),
      )
      .min(2)
      .max(3),
  })
  .superRefine((story, ctx) => {
    const words = story.paragraphs.flatMap((p) => ltTokens(p.lt)).length;
    if (words < 50 || words > 140) {
      ctx.addIssue({
        code: "custom",
        message: `история должна быть 50–140 слов, получилось ${words}`,
        path: ["paragraphs"],
      });
    }
  });

export type StoryContent = z.infer<typeof storyContentSchema>;

/**
 * Доля знакомых слов текста (0..1): леммы и формы словаря + служебный
 * минимум из lib/mining. Для проверки «преимущественно изученная лексика».
 */
export function knownRatio(
  text: string,
  words: { lemma: string; morphology: Record<string, string> | null }[],
): number {
  const known = buildKnownForms(words);
  const tokens = ltTokens(text);
  if (tokens.length === 0) return 0;
  let knownCount = 0;
  tokens.forEach((token, i) => {
    const norm = token.toLowerCase();
    // используем ту же логику знакомости, что и майнинг: короткие,
    // служебные, формы словаря и имена собственные не в начале
    if (
      norm.length <= 2 ||
      known.has(stripForCompare(norm)) ||
      isService(norm) ||
      (i > 0 && /^[A-ZĄČĘĖĮŠŲŪŽ]/u.test(token))
    ) {
      knownCount++;
    }
  });
  return knownCount / tokens.length;
}

import { stripDiacritics } from "./answer";

function stripForCompare(word: string): string {
  return stripDiacritics(word);
}

const SERVICE = new Set(
  (
    "ir o bet ar ne taip yra nera tai cia ten as tu jis ji mes jus jie jos " +
    "mano tavo jo jos musu jusu kas ka kur kada kaip kodel kiek koks kokia " +
    "i is su prie ant be apie per po uz nuo iki pas del tarp " +
    "sis si tas ta labas gerai jau dar tik pat vel visi viskas dabar vakar " +
    "rytoj siandien visada daznai kartais labai daug mazai"
  ).split(/\s+/),
);

function isService(word: string): boolean {
  return SERVICE.has(stripDiacritics(word));
}
