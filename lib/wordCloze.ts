import { z } from "zod";
import { stripDiacritics } from "./answer";
import type { LessonContent } from "./lesson";

/**
 * Cloze-ввод (шаг 48): предложение из материалов урока с пропущенным
 * словом целиком. Источники: примеры vocab, фразы сборки и
 * дозаработанные LLM предложения (кэш в lessons.content.cloze).
 */

export const wordClozeCardSchema = z.object({
  /** полное литовское предложение */
  lt: z.string().min(5),
  ru: z.string().min(3),
  /** слово из предложения (в той форме, как в нём стоит) */
  target: z.string().min(2),
});

export const wordClozeListSchema = z.object({
  cloze: z.array(wordClozeCardSchema).min(4).max(8),
});

export type WordClozeCard = z.infer<typeof wordClozeCardSchema>;

/** content урока в БД: базовый + опциональный кэш cloze-предложений. */
export type LessonContentStored = LessonContent & { cloze?: WordClozeCard[] };

export type WordClozeItem = {
  /** предложение с ___ на месте слова */
  sentence: string;
  ru: string;
  /** что впечатать (слово в форме из предложения) */
  answer: string;
  /** лемма — для привязки ошибки к слову */
  lemma: string;
};

const CYRILLIC = /[\u0400-\u04FF]/;

/**
 * Пример словаря «Lt sakinys. — Русский перевод.» → две половины.
 * Тире может стоять и внутри самого предложения («Vilnius — senas
 * miestas. — Вильнюс — старый город.»), поэтому при русских переводах
 * граница ищется по последнему тире, слева от которого ещё нет
 * кириллицы: иначе литовской частью становится одно слово «Vilnius».
 */
export function splitExample(example: string): { lt: string; ru: string } | null {
  const parts = example.split(/\s+—\s+/);
  if (parts.length < 2) return null;
  let boundary = 1;
  if (CYRILLIC.test(example)) {
    for (let i = 1; i < parts.length; i++) {
      if (CYRILLIC.test(parts.slice(0, i).join(" — "))) break;
      boundary = i;
    }
  }
  const lt = parts.slice(0, boundary).join(" — ").trim();
  const ru = parts.slice(boundary).join(" — ").trim();
  if (lt.length < 3 || ru.length < 2) return null;
  return { lt, ru };
}

function normalize(word: string): string {
  return stripDiacritics(word.toLowerCase());
}

/** Общий префикс двух строк. */
function commonPrefixLen(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * Найти в предложении слово-форму леммы и закрыть его пропуском.
 * Совпадение: точное или по общему префиксу (флексия). null — леммы
 * в предложении нет (пример оказался про другое слово).
 */
export function blankWord(
  sentence: string,
  lemma: string,
): { sentence: string; answer: string } | null {
  const tokens = sentence.split(/(\s+)/); // сохраняем пробелы для сборки
  const lemmaNorm = normalize(lemma.split("/")[0].trim());
  const minPrefix = Math.max(3, lemmaNorm.length - 3);

  let best: { index: number; score: number } | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const clean = tokens[i].replace(/[.,!?;:«»"()—–]/gu, "");
    if (clean.length < 2) continue;
    const norm = normalize(clean);
    const score =
      norm === lemmaNorm ? 1000 : commonPrefixLen(norm, lemmaNorm) >= minPrefix ? commonPrefixLen(norm, lemmaNorm) : 0;
    if (score > 0 && (!best || score > best.score)) best = { index: i, score };
  }
  if (!best) return null;

  const token = tokens[best.index];
  const answer = token.replace(/[.,!?;:«»"()—–]/gu, "");
  tokens[best.index] = token.replace(answer, "___");
  return { sentence: tokens.join(""), answer };
}

/**
 * Пропуск ТОЛЬКО на словарной форме слова: в примерах уроков слово
 * часто стоит в косвенном падеже («Sesers knyga», «Šeštadienį»), и
 * задание требовало бы формы, которую ученик ещё не проходил.
 */
export function blankLemmaForm(
  sentence: string,
  lemma: string,
): { sentence: string; answer: string } | null {
  // «ne — нет» примером не является: пропуск съел бы всё предложение
  if (sentence.trim().split(/\s+/).length < 2) return null;
  const blanked = blankWord(sentence, lemma);
  if (!blanked) return null;
  const variants = lemma.split("/").map((part) => normalize(part.trim()));
  return variants.includes(normalize(blanked.answer)) ? blanked : null;
}

/**
 * Пример годится к показу, только если это настоящая фраза, а не сама
 * карточка («ąžuolas — дуб»): иначе он ничего не добавляет к слову.
 */
export function usefulExample(example: string | null | undefined): string | null {
  if (!example) return null;
  const split = splitExample(example);
  if (!split) return null;
  return split.lt.trim().split(/\s+/).length >= 2 ? example : null;
}

/**
 * Cloze-набор из материалов урока: примеры vocab + фразы сборки +
 * кэшированные LLM-предложения. Дубли предложений отбрасываются.
 */
export function clozeFromLesson(content: LessonContentStored): WordClozeItem[] {
  const items: WordClozeItem[] = [];
  const seen = new Set<string>();

  const push = (sentence: string, ru: string, answer: string, lemma: string) => {
    const key = sentence.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ sentence, ru, answer, lemma });
  };

  for (const v of content.vocab) {
    const split = splitExample(v.example);
    if (!split) continue;
    const blanked = blankWord(split.lt, v.lt);
    if (blanked) push(blanked.sentence, split.ru, blanked.answer, v.lt);
  }

  const lemmas = content.vocab.map((v) => v.lt);
  for (const e of content.exercises) {
    if (e.type !== "assemble") continue;
    for (const lemma of lemmas) {
      const blanked = blankWord(e.lt, lemma);
      if (blanked) {
        push(blanked.sentence, e.ru, blanked.answer, lemma);
        break; // одной фразе — один пропуск
      }
    }
  }

  for (const card of content.cloze ?? []) {
    const blanked = blankWord(card.lt, card.target);
    if (blanked) {
      // лемма для привязки: слово vocab, чьей формой является target
      const lemma =
        lemmas.find((l) => blankWord(card.lt, l)?.answer === blanked.answer) ?? card.target;
      push(blanked.sentence, card.ru, blanked.answer, lemma);
    }
  }

  return items;
}
