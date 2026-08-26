import { checkTyped, type TypedVerdict } from "../answer";
import { CASE_LABELS, isCompleteNounParadigm, type CaseKey } from "./types";
import type { FormWord } from "./generate";

/**
 * Cloze на падежные конструкции (шаг 44): управление падежом — предлоги
 * и глаголы. Шаблон держит управляющее слово, пропущено существительное;
 * формы подставляет код из парадигмы (LLM может поставлять только
 * контексты-шаблоны той же структуры — через параметр templates).
 */

export type ClozeTemplate = {
  id: string;
  /** управляющее слово с подписью управления, например «į + galininkas» */
  governor: string;
  caseKey: CaseKey;
  /** литовское предложение с ___ на месте существительного */
  lt: string;
  ru: string;
};

/** Статические шаблоны управления: предлоги и глаголы. */
export const CLOZE_TEMPLATES: ClozeTemplate[] = [
  // предлоги
  { id: "i-gal", governor: "į + galininkas", caseKey: "ka", lt: "Aš einu į ___ .", ru: "Я иду в ..." },
  { id: "is-kilm", governor: "iš + kilmininkas", caseKey: "ko", lt: "Jis grįžta iš ___ .", ru: "Он возвращается из ..." },
  { id: "prie-kilm", governor: "prie + kilmininkas", caseKey: "ko", lt: "Mes gyvename prie ___ .", ru: "Мы живём возле ..." },
  { id: "su-inag", governor: "su + įnagininkas", caseKey: "kuo", lt: "Aš einu su ___ .", ru: "Я иду с ..." },
  { id: "be-kilm", governor: "be + kilmininkas", caseKey: "ko", lt: "Sunku gyventi be ___ .", ru: "Трудно жить без ..." },
  { id: "apie-gal", governor: "apie + galininkas", caseKey: "ka", lt: "Mes kalbame apie ___ .", ru: "Мы говорим о ..." },
  { id: "ant-kilm", governor: "ant + kilmininkas", caseKey: "ko", lt: "Knyga guli ant ___ .", ru: "Книга лежит на ..." },
  // глаголы с управлением
  { id: "laukti-kilm", governor: "laukti + kilmininkas", caseKey: "ko", lt: "Aš laukiu ___ .", ru: "Я жду ..." },
  { id: "ieskoti-kilm", governor: "ieškoti + kilmininkas", caseKey: "ko", lt: "Jie ieško ___ .", ru: "Они ищут ..." },
  { id: "dekoti-naud", governor: "dėkoti + naudininkas", caseKey: "kam", lt: "Noriu padėkoti ___ .", ru: "Хочу поблагодарить ..." },
  { id: "padeti-naud", governor: "padėti + naudininkas", caseKey: "kam", lt: "Jis padeda ___ .", ru: "Он помогает ..." },
  { id: "dometis-inag", governor: "domėtis + įnagininkas", caseKey: "kuo", lt: "Ji domisi ___ .", ru: "Она интересуется ..." },
  { id: "megti-gal", governor: "mėgti + galininkas", caseKey: "ka", lt: "Aš mėgstu ___ .", ru: "Я люблю ..." },
  { id: "tureti-gal", governor: "turėti + galininkas", caseKey: "ka", lt: "Mes turime ___ .", ru: "У нас есть ..." },
];

export type ClozeTask = {
  wordId: number;
  lemma: string;
  ru: string;
  targetKey: string;
  plural: boolean;
  expected: string;
  template: ClozeTemplate;
  caseLabel: string;
  /** формы слова — словарь для правила диакритики п.26 */
  wordForms: string[];
};

/** Задание по шаблону; null — у слова нет полной именной парадигмы. */
export function clozeTask(
  word: FormWord,
  template: ClozeTemplate,
  plural: boolean,
): ClozeTask | null {
  const m = word.morphology;
  if (!m || !isCompleteNounParadigm(m)) return null;
  const targetKey = `${plural ? "dgs" : "vns"}_${template.caseKey}`;
  return {
    wordId: word.id,
    lemma: word.lemma,
    ru: word.ru,
    targetKey,
    plural,
    expected: m[targetKey as keyof typeof m] as string,
    template,
    caseLabel: CASE_LABELS[template.caseKey],
    wordForms: [...new Set(Object.values(m))],
  };
}

/** Подбор: случайные пары (слово, шаблон) без повторов, число вперемешку. */
export function pickClozeTasks(
  words: FormWord[],
  count: number,
  rng: () => number = Math.random,
  templates: ClozeTemplate[] = CLOZE_TEMPLATES,
): ClozeTask[] {
  const nouns = words.filter((w) => w.morphology && isCompleteNounParadigm(w.morphology));
  if (nouns.length === 0 || templates.length === 0) return [];
  const tasks: ClozeTask[] = [];
  const used = new Set<string>();
  let guard = count * 30;
  while (tasks.length < count && guard-- > 0) {
    const word = nouns[Math.floor(rng() * nouns.length)];
    const template = templates[Math.floor(rng() * templates.length)];
    const pairId = `${word.id}:${template.id}`;
    if (used.has(pairId)) continue;
    used.add(pairId);
    const task = clozeTask(word, template, rng() < 0.35);
    if (task) tasks.push(task);
  }
  return tasks;
}

/** Умная проверка формы (пороги по длине, диакритика по п.26). */
export function checkClozeAnswer(answer: string, task: ClozeTask): TypedVerdict {
  return checkTyped(answer, task.expected, { dictionary: task.wordForms });
}
