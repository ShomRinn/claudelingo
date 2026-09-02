import { checkTyped, type TypedVerdict } from "../answer";
import { isFormKeyCovered } from "./covered";
import { isCompleteNounParadigm, CASE_LABELS, type CaseKey } from "./types";
import type { FormWord } from "./generate";

/**
 * Подстановочный дрилл склонений (шаг 42): одна базовая фраза со слотом,
 * серия разных слов в нужный падеж, ввод полной формы.
 */

export type DrillTemplate = {
  id: string;
  caseKey: CaseKey;
  /** литовская фраза с ___ */
  lt: string;
  /** русская подсказка смысла фразы */
  ru: string;
};

/** Статические шаблоны по падежам: рамка грамматически требует падеж. */
export const DRILL_TEMPLATES: DrillTemplate[] = [
  { id: "kas-stai", caseKey: "kas", lt: "Štai ___ .", ru: "Вот ..." },
  { id: "kas-patinka", caseKey: "kas", lt: "Man patinka ___ .", ru: "Мне нравится ..." },
  { id: "ko-nera", caseKey: "ko", lt: "Čia nėra ___ .", ru: "Здесь нет ..." },
  { id: "ko-laukiu", caseKey: "ko", lt: "Aš laukiu ___ .", ru: "Я жду ..." },
  { id: "kam-aciu", caseKey: "kam", lt: "Ačiū ___ .", ru: "Спасибо ..." },
  { id: "kam-dovana", caseKey: "kam", lt: "Tai dovana ___ .", ru: "Это подарок ..." },
  { id: "ka-matau", caseKey: "ka", lt: "Aš matau ___ .", ru: "Я вижу ..." },
  { id: "ka-turiu", caseKey: "ka", lt: "Aš turiu ___ .", ru: "У меня есть ..." },
  { id: "kuo-domiuosi", caseKey: "kuo", lt: "Aš domiuosi ___ .", ru: "Я интересуюсь ..." },
  { id: "kur-vyksta", caseKey: "kur", lt: "Viskas vyksta ___ .", ru: "Всё происходит в ..." },
];

export type DrillItem = {
  wordId: number;
  lemma: string;
  ru: string;
  targetKey: string;
  /** «(мн. ч.)» в подсказке, когда дриллим множественное */
  plural: boolean;
  expected: string;
  /** все формы слова — словарь для правила диакритики п.26 */
  wordForms: string[];
};

export type DrillSeries = {
  template: DrillTemplate;
  caseLabel: string;
  items: DrillItem[];
};

export const DRILL_MIN = 3;
export const DRILL_MAX = 10;

/**
 * Серия подстановок: случайный шаблон, разные слова (без повторов) в
 * нужный падеж; число вперемешку. null — годных слов меньше DRILL_MIN.
 */
export function buildDrillSeries(
  words: FormWord[],
  length = 8,
  rng: () => number = Math.random,
  /** пройденные грамматические ключи; null/undefined — без фильтра */
  covered?: Set<string> | null,
): DrillSeries | null {
  const nouns = words.filter((w) => w.morphology && isCompleteNounParadigm(w.morphology));
  if (nouns.length < DRILL_MIN) return null;

  const templates = covered
    ? DRILL_TEMPLATES.filter((t) => isFormKeyCovered(`vns_${t.caseKey}`, covered))
    : DRILL_TEMPLATES;
  if (templates.length === 0) return null;
  const template = templates[Math.floor(rng() * templates.length)];
  const want = Math.max(DRILL_MIN, Math.min(length, DRILL_MAX, nouns.length));

  // Fisher–Yates по копии и первые want слов
  const pool = [...nouns];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const dgsOk = !covered || isFormKeyCovered(`dgs_${template.caseKey}`, covered);
  const items = pool.slice(0, want).map((word) => {
    const plural = dgsOk && rng() < 0.35;
    const targetKey = `${plural ? "dgs" : "vns"}_${template.caseKey}`;
    const m = word.morphology!;
    return {
      wordId: word.id,
      lemma: word.lemma,
      ru: word.ru,
      targetKey,
      plural,
      expected: m[targetKey],
      wordForms: [...new Set(Object.values(m))],
    };
  });

  return { template, caseLabel: CASE_LABELS[template.caseKey], items };
}

/**
 * Умная проверка полной формы: опечатки по порогу длины, потерянная
 * диакритика — предупреждение, если не совпала с другой формой слова.
 */
export function checkDrillAnswer(answer: string, item: DrillItem): TypedVerdict {
  return checkTyped(answer, item.expected, { dictionary: item.wordForms });
}
