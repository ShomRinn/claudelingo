import { damerauLevenshtein, stripDiacritics, type TypedVerdict } from "../answer";
import { checkLtAnswer } from "../typedReview";
import { commonStem } from "../morph/ending";
import {
  planSkillSession,
  shuffle,
  summarizeStages,
  withRetry as engineWithRetry,
  type ProgressMap,
  type RetryModes,
  type SkillItem,
  type SkillShow,
  type SkillStage,
  type StageSummary,
} from "./engine";

/**
 * Тренажёр «Вопросы»: сами слова-вопросы (kas, ko, kur, kada…) и
 * окончания существительных под вопросы Ko? Kur? Kam? Ką? Kuo? — на
 * словах из словаря ученика. Окончание учится не на одном слове, а как
 * правило для типа слов (-as, -is/-ys, -a, -ė, -us): задания берут
 * разные слова этого типа.
 */

export type QuestionWord = { code: string; lt: string; ru: string; stage: number };

export const QUESTION_WORDS: QuestionWord[] = [
  { code: "kas", lt: "kas", ru: "кто? что?", stage: 0 },
  { code: "ko", lt: "ko", ru: "кого? чего? (нет …)", stage: 0 },
  { code: "kur", lt: "kur", ru: "где? куда?", stage: 0 },
  { code: "kada", lt: "kada", ru: "когда?", stage: 0 },
  { code: "kodel", lt: "kodėl", ru: "почему?", stage: 0 },
  { code: "kaip", lt: "kaip", ru: "как?", stage: 0 },
  { code: "kiek", lt: "kiek", ru: "сколько?", stage: 0 },
  { code: "kieno", lt: "kieno", ru: "чей? чья?", stage: 0 },
  { code: "iskur", lt: "iš kur", ru: "откуда?", stage: 0 },
  { code: "koks", lt: "koks", ru: "какой?", stage: 0 },
  { code: "kokia", lt: "kokia", ru: "какая?", stage: 0 },
  { code: "kuris", lt: "kuris", ru: "который?", stage: 0 },
  { code: "kam", lt: "kam", ru: "кому? чему?", stage: 2 },
  { code: "ka", lt: "ką", ru: "кого? что? (вижу …)", stage: 2 },
  { code: "kuo", lt: "kuo", ru: "кем? чем?", stage: 2 },
];

export type ClassCode = "as" | "is" | "a" | "e" | "us";

export const NOUN_CLASSES: { code: ClassCode; title: string }[] = [
  { code: "as", title: "-as" },
  { code: "is", title: "-is, -ys" },
  { code: "a", title: "-a" },
  { code: "e", title: "-ė" },
  { code: "us", title: "-us" },
];

export type CaseCode = "ko" | "kur" | "kam" | "ka" | "kuo" | "pkas" | "pko" | "pkur";

type CaseInfo = {
  formKey: string;
  label: string;
  ru: string;
  stage: number;
  /** рамки: литовская фраза с ___ и её смысл */
  frames: [string, string][];
};

export const CASES: Record<CaseCode, CaseInfo> = {
  ko: {
    formKey: "vns_ko",
    label: "Ko?",
    ru: "кого? чего?",
    stage: 1,
    frames: [
      ["Čia nėra ___.", "Здесь нет …"],
      ["Aš neturiu ___.", "У меня нет …"],
    ],
  },
  kur: {
    formKey: "vns_kur",
    label: "Kur?",
    ru: "где? в чём?",
    stage: 1,
    frames: [
      ["Viskas vyksta ___.", "Всё происходит в …"],
      ["Mes esame ___.", "Мы находимся в …"],
    ],
  },
  kam: {
    formKey: "vns_kam",
    label: "Kam?",
    ru: "кому? чему?",
    stage: 2,
    frames: [
      ["Tai dovana ___.", "Это подарок для …"],
      ["Ačiū ___.", "Спасибо …"],
    ],
  },
  ka: {
    formKey: "vns_ka",
    label: "Ką?",
    ru: "кого? что? (вижу …)",
    stage: 2,
    frames: [
      ["Aš matau ___.", "Я вижу …"],
      ["Aš turiu ___.", "У меня есть …"],
    ],
  },
  kuo: {
    formKey: "vns_kuo",
    label: "Kuo?",
    ru: "кем? чем?",
    stage: 2,
    frames: [
      ["Aš domiuosi ___.", "Я интересуюсь …"],
      ["Aš džiaugiuosi ___.", "Я радуюсь …"],
    ],
  },
  pkas: {
    formKey: "dgs_kas",
    label: "Kas?",
    ru: "кто? что? (несколько)",
    stage: 3,
    frames: [
      ["Štai ___.", "Вот …"],
      ["Čia yra ___.", "Здесь есть …"],
    ],
  },
  pko: {
    formKey: "dgs_ko",
    label: "Ko?",
    ru: "кого? чего? (несколько)",
    stage: 3,
    frames: [
      ["Čia nėra ___.", "Здесь нет …"],
      ["Aš neturiu ___.", "У меня нет …"],
    ],
  },
  pkur: {
    formKey: "dgs_kur",
    label: "Kur?",
    ru: "где? в чём? (несколько)",
    stage: 3,
    frames: [
      ["Viskas vyksta ___.", "Всё происходит в …"],
      ["Mes esame ___.", "Мы находимся в …"],
    ],
  },
};

const CASE_ORDER: CaseCode[] = ["ko", "kur", "kam", "ka", "kuo", "pkas", "pko", "pkur"];

/**
 * Окончание формы у каждого типа слов. Слово годится для задания, только
 * если его форма действительно так кончается: неправильные слова
 * (moteris, žmogus во множественном) правило не иллюстрируют.
 */
const ENDINGS: Record<ClassCode, Record<CaseCode, string>> = {
  as: { ko: "o", kur: "e", kam: "ui", ka: "ą", kuo: "u", pkas: "ai", pko: "ų", pkur: "uose" },
  is: { ko: "io", kur: "yje", kam: "iui", ka: "į", kuo: "iu", pkas: "iai", pko: "ių", pkur: "iuose" },
  a: { ko: "os", kur: "oje", kam: "ai", ka: "ą", kuo: "a", pkas: "os", pko: "ų", pkur: "ose" },
  e: { ko: "ės", kur: "ėje", kam: "ei", ka: "ę", kuo: "e", pkas: "ės", pko: "ių", pkur: "ėse" },
  us: { ko: "aus", kur: "uje", kam: "ui", ka: "ų", kuo: "umi", pkas: "ūs", pko: "ų", pkur: "uose" },
};

export function endingOf(cls: ClassCode, c: CaseCode): string {
  return ENDINGS[cls][c];
}

export const QUESTION_STAGES: SkillStage[] = [
  { index: 0, title: "Слова-вопросы" },
  { index: 1, title: "Ko? Kur? · один предмет" },
  { index: 2, title: "Kam? Ką? Kuo? · один предмет" },
  { index: 3, title: "Kas? Ko? Kur? · несколько" },
];

/** Существительное словаря с формами. */
export type Noun = {
  id: number;
  lemma: string;
  ru: string;
  forms: Record<string, string>;
  /** выучено или пришло из пройденного урока — знакомое слово */
  known: boolean;
};

export function classOf(noun: Pick<Noun, "lemma" | "forms">): ClassCode | null {
  const lemma = noun.lemma.trim().toLowerCase();
  if (!/^[\p{L}]+$/u.test(lemma)) return null; // фразы и пары «a / b» — мимо
  const ko = noun.forms.vns_ko?.toLowerCase() ?? "";
  const kur = noun.forms.vns_kur?.toLowerCase() ?? "";
  if (ko.endsWith("io") && kur.endsWith("yje") && /(is|ys|ias)$/.test(lemma)) return "is";
  if (lemma.endsWith("as") && ko.endsWith("o")) return "as";
  if (lemma.endsWith("us") && ko.endsWith("aus")) return "us";
  if (lemma.endsWith("a") && ko.endsWith("os")) return "a";
  if (lemma.endsWith("ė") && ko.endsWith("ės")) return "e";
  return null;
}

/** Годится ли слово для задания на этот вопрос: форма есть и по правилу. */
export function fitsCase(noun: Noun, cls: ClassCode, c: CaseCode): boolean {
  const form = noun.forms[CASES[c].formKey]?.toLowerCase();
  if (!form || !form.endsWith(ENDINGS[cls][c])) return false;
  // у слов на -a форма Kuo? совпадает с исходной (mama) — это и есть правило
  return form !== noun.lemma.toLowerCase() || c === "kuo";
}

export type QuestionItem = SkillItem &
  (
    | { kind: "word"; word: QuestionWord }
    | { kind: "ending"; caseCode: CaseCode; cls: ClassCode; nouns: Noun[] }
  );

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Единицы учёбы: слова-вопросы и окончания тех типов слов, что есть в словаре. */
export function buildQuestionItems(nouns: Noun[]): QuestionItem[] {
  const items: DistributiveOmit<QuestionItem, "id">[] = [];
  for (const word of QUESTION_WORDS) {
    items.push({ key: `q:w-${word.code}`, stage: word.stage, kind: "word", word });
  }
  const classified = nouns
    .map((n) => ({ n, cls: classOf(n) }))
    .filter((x): x is { n: Noun; cls: ClassCode } => x.cls !== null);
  for (const c of CASE_ORDER) {
    for (const { code: cls } of NOUN_CLASSES) {
      const fit = classified.filter((x) => x.cls === cls && fitsCase(x.n, cls, c)).map((x) => x.n);
      if (fit.length === 0) continue;
      // знакомые слова — в первую очередь; если их нет, любые из словаря
      const known = fit.filter((n) => n.known);
      items.push({
        key: `q:${c}-${cls}`,
        stage: CASES[c].stage,
        kind: "ending",
        caseCode: c,
        cls,
        nouns: known.length > 0 ? known : fit,
      });
    }
  }
  // сначала слова-вопросы, потом по ступеням — порядок ввода новых
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => a.item.stage - b.item.stage || a.i - b.i)
    .map(({ item }, i) => ({ ...item, id: i + 1 }) as QuestionItem);
}

export type QuestionShow = SkillShow<QuestionItem>;

export const WORD_REVIEW_MODES = ["choice", "typed", "dictation", "meaning"];
export const ENDING_REVIEW_MODES = ["choice", "typed", "frame", "ask"];

/** Сколько единиц учим одновременно. */
export const QUESTIONS_IN_PROGRESS = 5;

export function questionStages(items: QuestionItem[], progress: ProgressMap): StageSummary[] {
  return summarizeStages(QUESTION_STAGES, items, progress);
}

export function planQuestionSession(
  items: QuestionItem[],
  progress: ProgressMap,
  rng: () => number = Math.random,
  limit: number = QUESTIONS_IN_PROGRESS,
): QuestionShow[] {
  // один круг режимов на оба вида единиц; неподходящий режим заменяется
  const shows = planSkillSession({
    items,
    stages: QUESTION_STAGES,
    progress,
    rng,
    limit,
    reviewModes: ["choice", "typed", "third", "fourth"],
    // у окончаний четвёртый шаг знакомства — фраза, а не диктант
    freshMode: (mode, item) => (item.kind === "ending" && mode === "dictation" ? "frame" : mode),
    pickValue: (item, r) =>
      item.kind === "ending" ? item.nouns[Math.floor(r() * item.nouns.length)].id : 0,
  });
  return shows.map((s) => ({
    ...s,
    mode:
      s.mode === "third"
        ? s.item.kind === "word"
          ? "dictation"
          : "frame"
        : s.mode === "fourth"
          ? s.item.kind === "word"
            ? "meaning"
            : "ask"
          : s.mode,
  }));
}

const QUESTION_RETRY: RetryModes = {
  retryMode: (mode) =>
    mode === "choice" ? "typed" : mode === "meaning" || mode === "intro" ? "choice" : mode,
  fillerModes: ["choice"],
};

export function withQuestionRetry(
  queue: QuestionShow[],
  index: number,
  show: QuestionShow,
): QuestionShow[] {
  return engineWithRetry(queue, index, show, QUESTION_RETRY);
}

/** Слово-пример задания на окончание. */
export function nounOf(show: QuestionShow): Noun | null {
  if (show.item.kind !== "ending") return null;
  return show.item.nouns.find((n) => n.id === show.value) ?? show.item.nouns[0] ?? null;
}

export function formOf(noun: Noun, c: CaseCode): string {
  return noun.forms[CASES[c].formKey];
}

/** Что звучит в задании: слово-вопрос или форма на знакомстве. */
export function questionAudioText(show: QuestionShow): string | null {
  if (show.item.kind === "word") {
    return show.mode === "intro" || show.mode === "dictation" ? show.item.word.lt : null;
  }
  if (show.mode !== "intro") return null;
  const noun = nounOf(show);
  return noun ? formOf(noun, show.item.caseCode) : null;
}

function squash(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Ответ-форма. Окончание и есть то, что учится, поэтому опечатку прощаем
 * только в основе: другая форма того же слова или чужое окончание —
 * ошибка.
 */
export function checkForm(input: string, expected: string, forms: string[]): TypedVerdict {
  const a = squash(input);
  const e = squash(expected);
  if (a.length === 0) return "wrong";
  if (a === e) return "correct";
  const others = [...new Set(forms.map(squash))].filter((f) => f !== e);
  if (others.includes(a)) return "wrong";
  if (others.some((o) => stripDiacritics(o) === stripDiacritics(a))) return "wrong";
  if (stripDiacritics(a) === stripDiacritics(e)) return "diacritic-warning";
  const stem = commonStem([e, ...others]);
  const ending = e.slice(stem.length);
  if (a.endsWith(ending) && damerauLevenshtein(a, e) <= 1 && e.length > 3) return "typo";
  return "wrong";
}

/** Слово-вопрос: написать другой вопрос (kas вместо kam) — ошибка. */
export function checkQuestionWord(input: string, expected: string): TypedVerdict {
  const a = squash(input);
  const e = squash(expected);
  if (a !== e && QUESTION_WORDS.some((w) => squash(w.lt) === a)) return "wrong";
  return checkLtAnswer(a, e, { dictionary: QUESTION_WORDS.map((w) => w.lt) });
}

/** Варианты к выбору слова-вопроса (по-литовски или по-русски). */
export function wordOptions(
  word: QuestionWord,
  side: "lt" | "ru",
  rng: () => number,
  pool: QuestionWord[] = QUESTION_WORDS,
): { options: string[]; correct: number } {
  const others = shuffle(
    pool.filter((w) => w.code !== word.code),
    rng,
  ).slice(0, 3);
  const options = shuffle([word, ...others], rng).map((w) => w[side]);
  return { options, correct: options.indexOf(word[side]) };
}

/** Варианты формы: другие формы того же слова. */
export function formOptions(
  noun: Noun,
  c: CaseCode,
  rng: () => number,
): { options: string[]; correct: number } {
  const right = formOf(noun, c);
  const plural = c.startsWith("p");
  const keys = Object.keys(noun.forms).filter((k) => !k.endsWith("sauksm"));
  // сначала формы того же числа — они и путаются
  const same = keys.filter((k) => k.startsWith(plural ? "dgs_" : "vns_"));
  const rest = keys.filter((k) => !same.includes(k));
  const candidates = [...shuffle(same, rng), ...shuffle(rest, rng)].map((k) => noun.forms[k]);
  const wrong = [...new Set(candidates)]
    .filter((f) => f && squash(f) !== squash(right))
    .slice(0, 3);
  const options = shuffle([right, ...wrong], rng);
  return { options, correct: options.indexOf(right) };
}

/** Вопросы на выбор в задании «на какой вопрос отвечает слово». */
export function askOptions(c: CaseCode): { options: string[]; correct: number } {
  const labels =
    c === "kam" || c === "ka" || c === "kuo"
      ? ["Ko?", "Kam?", "Ką?", "Kuo?"]
      : ["Kas?", "Ko?", "Kur?"];
  return { options: labels, correct: labels.indexOf(CASES[c].label) };
}

/** Один предмет или несколько — во фразе сама форма этого не скажет. */
export function isPlural(c: CaseCode): boolean {
  return c.startsWith("p");
}

export function frameOf(c: CaseCode, rng: () => number): { lt: string; ru: string } {
  const frames = CASES[c].frames;
  const [lt, ru] = frames[Math.floor(rng() * frames.length)];
  return { lt, ru };
}
