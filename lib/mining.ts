import { stripDiacritics } from "./answer";

/**
 * Sentence mining (шаг 49, 1T-принцип): из текстового слоя учебника
 * достаём предложения, где ровно ОДНО слово незнакомо пользователю.
 */

/** Служебный минимум: считается знакомым всегда. */
const SERVICE_WORDS = new Set(
  (
    "ir o bet ar ne taip yra nėra tai čia ten aš tu jis ji mes jūs jie jos " +
    "mano tavo jo jos mūsų jūsų kas ką kur kada kaip kodėl kiek koks kokia " +
    "į iš su prie ant be apie per po už nuo iki pas dėl tarp " +
    "šis ši tas ta šitas labas gerai blogai jau dar tik pat vėl visi viskas " +
    "dabar vakar rytoj šiandien visada dažnai kartais labai daug mažai truputį"
  )
    .split(/\s+/)
    .map((w) => stripDiacritics(w)),
);

function normalize(token: string): string {
  return stripDiacritics(token.toLowerCase());
}

/** Литовские токены-слова предложения (без пунктуации и цифр). */
export function ltTokens(sentence: string): string[] {
  return (sentence.match(/[A-Za-zĄ-žąčęėįšųūž]+/gu) ?? []).filter((t) => t.length > 0);
}

/**
 * Набор «знакомых» форм: леммы словаря (пары «a / b» — по частям)
 * плюс все формы заполненных парадигм.
 */
export function buildKnownForms(
  words: { lemma: string; morphology: Record<string, string> | null }[],
): Set<string> {
  const known = new Set<string>();
  for (const w of words) {
    for (const part of w.lemma.split("/")) {
      const lemma = part.trim();
      if (lemma) known.add(normalize(lemma));
    }
    for (const form of Object.values(w.morphology ?? {})) {
      known.add(normalize(form));
    }
  }
  return known;
}

function isKnownToken(token: string, index: number, known: Set<string>): boolean {
  const norm = normalize(token);
  if (norm.length <= 2) return true; // предлоги/союзы-коротышки не считаем
  if (SERVICE_WORDS.has(norm)) return true;
  if (known.has(norm)) return true;
  // имя собственное не в начале предложения — не «новое слово»
  if (index > 0 && /^[A-ZĄČĘĖĮŠŲŪŽ]/u.test(token)) return true;
  return false;
}

/**
 * 1T-фильтр: ровно одно незнакомое слово → оно и есть target;
 * ноль или больше одного — null.
 */
export function oneTTarget(sentence: string, known: Set<string>): string | null {
  const tokens = ltTokens(sentence);
  const unknown: string[] = [];
  tokens.forEach((token, i) => {
    if (!isKnownToken(token, i, known)) unknown.push(token);
  });
  return unknown.length === 1 ? unknown[0] : null;
}

const MIN_WORDS = 4;
const MAX_WORDS = 12;

/** Текст → предложения-кандидаты приличного вида. */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/gu, " ")
    .split(/(?<=[.!?])\s+/u)
    .map((s) => s.trim())
    .filter((s) => {
      const words = ltTokens(s);
      if (words.length < MIN_WORDS || words.length > MAX_WORDS) return false;
      if (/\d/.test(s)) return false; // номера упражнений и страниц
      if (!/[.!?]$/.test(s)) return false;
      // мусор вёрстки: слишком много не-буквенных символов
      const letters = s.replace(/[^A-Za-zĄ-žąčęėįšųūž]/gu, "").length;
      return letters / s.length > 0.7;
    });
}

export type MinedCandidate = { lt: string; target: string };

/** Кандидаты 1T из текста (дедуп по предложению). */
export function mineCandidates(
  text: string,
  known: Set<string>,
  limit = 40,
): MinedCandidate[] {
  const out: MinedCandidate[] = [];
  const seen = new Set<string>();
  for (const sentence of splitSentences(text)) {
    const key = sentence.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const target = oneTTarget(sentence, known);
    if (target) out.push({ lt: sentence, target });
    if (out.length >= limit) break;
  }
  return out;
}
