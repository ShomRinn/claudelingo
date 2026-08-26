import {
  CASE_LABELS,
  isCompleteNounParadigm,
  isCompleteVerbParadigm,
  NOUN_FORM_KEYS,
  VERB_FORM_KEYS,
  type CaseKey,
  type NounFormKey,
  type PersonKey,
  type TenseKey,
  type VerbFormKey,
} from "./types";

/**
 * Генератор «выбери форму» (шаг 40): предложение-рамка с пропуском,
 * правильная форма + дистракторы из той же парадигмы.
 */

export type FormWord = {
  id: number;
  lemma: string;
  ru: string;
  pos: string | null;
  morphology: Record<string, string> | null;
};

export type FormExercise = {
  wordId: number;
  lemma: string;
  ru: string;
  targetKey: string;
  question: string;
  options: string[];
  correct: number;
};

/** Рамки, грамматически требующие нужный падеж (подходят любой лексике). */
const CASE_FRAMES: Record<CaseKey, string> = {
  kas: "Štai ___ .",
  ko: "Čia nėra ___ .",
  kam: "Ačiū ___ .",
  ka: "Aš matau ___ .",
  kuo: "Aš domiuosi ___ .",
  kur: "Viskas vyksta ___ .",
  sauksm: "Labas, ___ !",
};

const TENSE_HINTS: Record<TenseKey, string> = {
  es: "dabar",
  but: "vakar",
  bus: "rytoj",
};

const PERSON_PRONOUNS: Record<PersonKey, string> = {
  "1sg": "Aš",
  "2sg": "Tu",
  "3sg": "Jis",
  "1pl": "Mes",
  "2pl": "Jūs",
  "3pl": "Jie",
};

function nounQuestion(lemma: string, ru: string, key: NounFormKey): string {
  const [num, caseKey] = key.split("_") as ["vns" | "dgs", CaseKey];
  const numLabel = num === "vns" ? "ед. ч." : "мн. ч.";
  return `${CASE_FRAMES[caseKey]}  ·  ${lemma} (${ru}) — ${numLabel}, ${CASE_LABELS[caseKey]}`;
}

function verbQuestion(lemma: string, ru: string, key: VerbFormKey): string {
  const [tense, person] = key.split("_") as [TenseKey, PersonKey];
  return `${PERSON_PRONOUNS[person]} ${TENSE_HINTS[tense]} ___ .  ·  ${lemma} (${ru})`;
}

/** Вопрос-рамка для любой клетки парадигмы (общий для choice и ending-input). */
export function formQuestion(lemma: string, ru: string, targetKey: string): string {
  return VERB_FORM_KEYS.includes(targetKey as VerbFormKey)
    ? verbQuestion(lemma, ru, targetKey as VerbFormKey)
    : nounQuestion(lemma, ru, targetKey as NounFormKey);
}

/** Ключи, по которым у слова можно строить упражнение. */
export function usableKeys(word: FormWord): string[] {
  const m = word.morphology;
  if (!m) return [];
  if (isCompleteNounParadigm(m)) return [...NOUN_FORM_KEYS];
  if (isCompleteVerbParadigm(m)) return [...VERB_FORM_KEYS];
  return [];
}

/**
 * Упражнение «выбери форму»: правильная форма + 3 дистрактора — та же
 * лемма в других клетках парадигмы (все варианты различны).
 * null — если в парадигме меньше 4 различных форм.
 */
export function formChoice(
  word: FormWord,
  targetKey: string,
  rng: () => number = Math.random,
): FormExercise | null {
  const m = word.morphology;
  if (!m || typeof m[targetKey] !== "string") return null;
  const correctForm = m[targetKey];

  const distractorPool = [
    ...new Set(
      Object.entries(m)
        .filter(([key, form]) => key !== targetKey && form !== correctForm)
        .map(([, form]) => form),
    ),
  ];
  if (distractorPool.length < 3) return null;

  // Fisher–Yates и три первых
  for (let i = distractorPool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [distractorPool[i], distractorPool[j]] = [distractorPool[j], distractorPool[i]];
  }
  const options = [correctForm, ...distractorPool.slice(0, 3)];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }

  const isVerb = VERB_FORM_KEYS.includes(targetKey as VerbFormKey);
  return {
    wordId: word.id,
    lemma: word.lemma,
    ru: word.ru,
    targetKey,
    question: isVerb
      ? verbQuestion(word.lemma, word.ru, targetKey as VerbFormKey)
      : nounQuestion(word.lemma, word.ru, targetKey as NounFormKey),
    options,
    correct: options.indexOf(correctForm),
  };
}

/**
 * Подбор тренировки: случайные пары (слово, клетка) без повторов пар,
 * слова чередуются. Меньше count упражнений — отдаём сколько есть.
 */
export function pickFormExercises(
  words: FormWord[],
  count: number,
  rng: () => number = Math.random,
): FormExercise[] {
  const pool = words
    .map((word) => ({ word, keys: usableKeys(word) }))
    .filter((e) => e.keys.length > 0);
  const exercises: FormExercise[] = [];
  const used = new Set<string>();
  let guard = count * 20;
  while (exercises.length < count && guard-- > 0 && pool.length > 0) {
    const entry = pool[Math.floor(rng() * pool.length)];
    const key = entry.keys[Math.floor(rng() * entry.keys.length)];
    const pairId = `${entry.word.id}:${key}`;
    if (used.has(pairId)) continue;
    used.add(pairId);
    const exercise = formChoice(entry.word, key, rng);
    if (exercise) exercises.push(exercise);
  }
  return exercises;
}
