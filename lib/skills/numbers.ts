import type { GraduationMode } from "../session";
import {
  planSkillSession,
  shuffle,
  summarizeStages,
  withRetry as engineWithRetry,
  type ProgressMap,
  type RetryModes,
  type SkillShow,
  type StageSummary,
} from "./engine";
import { checkLtAnswer } from "../typedReview";
import type { TypedVerdict } from "../answer";

/**
 * Тренажёр чисел (литовский). Числа не хранятся словами словаря: их
 * собирает генератор, а учатся «единицы» — отдельные числа (1…10, 11…19,
 * десятки, сотни) и диапазоны составных чисел (21–29, 101–199 …).
 *
 * Порядок ступеней задан: следующая открывается, когда предыдущая в
 * основном выучена. Новое число сначала показывается, потом проверяется —
 * так же, как новое слово в словаре.
 */

const UNITS_M = ["", "vienas", "du", "trys", "keturi", "penki", "šeši", "septyni", "aštuoni", "devyni"];
const UNITS_F = ["", "viena", "dvi", "trys", "keturios", "penkios", "šešios", "septynios", "aštuonios", "devynios"];
const TEENS = [
  "dešimt",
  "vienuolika",
  "dvylika",
  "trylika",
  "keturiolika",
  "penkiolika",
  "šešiolika",
  "septyniolika",
  "aštuoniolika",
  "devyniolika",
];
const TENS = [
  "",
  "",
  "dvidešimt",
  "trisdešimt",
  "keturiasdešimt",
  "penkiasdešimt",
  "šešiasdešimt",
  "septyniasdešimt",
  "aštuoniasdešimt",
  "devyniasdešimt",
];

/** Число 1…1000 словами. feminine — форма для слов вроде «gatvė». */
export function numberToLt(n: number, feminine = false): string {
  if (!Number.isInteger(n) || n < 1 || n > 1000) {
    throw new Error(`numberToLt: ${n} вне 1…1000`);
  }
  if (n === 1000) return "tūkstantis";
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 1) parts.push("šimtas");
  else if (hundreds > 1) parts.push(`${UNITS_M[hundreds]} šimtai`);
  if (rest >= 10 && rest < 20) {
    parts.push(TEENS[rest - 10]);
  } else {
    const tens = Math.floor(rest / 10);
    const unit = rest % 10;
    if (tens >= 2) parts.push(TENS[tens]);
    if (unit > 0) parts.push((feminine ? UNITS_F : UNITS_M)[unit]);
  }
  return parts.join(" ");
}

/** Примеры с листа урока: форма числа для слов женского рода. */
export const FEMININE_EXAMPLES: Record<number, { lt: string; ru: string }> = {
  1: { lt: "stotelė", ru: "остановка" },
  2: { lt: "gatvės", ru: "улицы" },
  4: { lt: "valandos", ru: "часа" },
  5: { lt: "bažnyčios", ru: "церквей" },
  6: { lt: "parduotuvės", ru: "магазинов" },
  7: { lt: "draugės", ru: "подруг" },
  8: { lt: "keleivės", ru: "пассажирок" },
  9: { lt: "valandos", ru: "часов" },
};

export type NumberItem = {
  /** порядковый номер единицы (≥1) — нужен очереди показов */
  id: number;
  /** ключ прогресса в БД */
  key: string;
  stage: number;
  kind: "exact" | "feminine" | "range";
  /** exact/feminine — само число; range — нижняя граница */
  value: number;
  /** range — верхняя граница (включительно) */
  to?: number;
};

export type NumberStage = { index: number; title: string };

export const NUMBER_STAGES: NumberStage[] = [
  { index: 0, title: "1–10" },
  { index: 1, title: "1–9 для слов вроде «gatvė»" },
  { index: 2, title: "11–19" },
  { index: 3, title: "20, 30 … 90" },
  { index: 4, title: "21–99" },
  { index: 5, title: "100 … 900" },
  { index: 6, title: "101–999" },
  { index: 7, title: "1000" },
];

function buildItems(): NumberItem[] {
  const raw: Omit<NumberItem, "id">[] = [];
  for (let n = 1; n <= 10; n++) raw.push({ key: `num:${n}`, stage: 0, kind: "exact", value: n });
  for (const n of [1, 2, 4, 5, 6, 7, 8, 9]) {
    raw.push({ key: `num:f${n}`, stage: 1, kind: "feminine", value: n });
  }
  for (let n = 11; n <= 19; n++) raw.push({ key: `num:${n}`, stage: 2, kind: "exact", value: n });
  for (let n = 20; n <= 90; n += 10) raw.push({ key: `num:${n}`, stage: 3, kind: "exact", value: n });
  for (let n = 20; n <= 90; n += 10) {
    raw.push({ key: `num:r${n + 1}-${n + 9}`, stage: 4, kind: "range", value: n + 1, to: n + 9 });
  }
  for (let n = 100; n <= 900; n += 100) raw.push({ key: `num:${n}`, stage: 5, kind: "exact", value: n });
  for (let n = 100; n <= 900; n += 100) {
    raw.push({ key: `num:r${n + 1}-${n + 99}`, stage: 6, kind: "range", value: n + 1, to: n + 99 });
  }
  raw.push({ key: "num:1000", stage: 7, kind: "exact", value: 1000 });
  return raw.map((item, i) => ({ ...item, id: i + 1 }));
}

export const NUMBER_ITEMS: NumberItem[] = buildItems();

/** Все словесные формы чисел — для проверки «ввёл другое настоящее число». */
export const NUMBER_DICTIONARY: string[] = [
  ...new Set([...UNITS_M, ...UNITS_F, ...TEENS, ...TENS, "šimtas", "šimtai", "tūkstantis"].filter(Boolean)),
];

export type { ProgressMap, StageSummary } from "./engine";
export { RETRY_GAP, spreadOut } from "./engine";

/** Сколько чисел учим одновременно. */
export const NUMBERS_IN_PROGRESS = 5;

export function stageSummaries(progress: ProgressMap): StageSummary[] {
  return summarizeStages(NUMBER_STAGES, NUMBER_ITEMS, progress);
}

export type NumberMode = GraduationMode | "reading";
export const NUMBER_REVIEW_MODES: NumberMode[] = ["choice", "typed", "dictation", "reading"];

export type NumberShow = SkillShow<NumberItem> & { mode: NumberMode };

/** Конкретное число для задания: у диапазона — не круглое. */
export function pickValue(item: NumberItem, rng: () => number): number {
  if (item.kind !== "range" || item.to === undefined) return item.value;
  const span = item.to - item.value + 1;
  for (let attempt = 0; attempt < 20; attempt++) {
    const n = item.value + Math.floor(rng() * span);
    if (n % 10 !== 0) return n;
  }
  return item.value;
}

/**
 * Занятие: числа в работе, новые — до лимита одновременно изучаемых
 * (серия «знакомство → выбор → ввод → на слух»), и пара выученных.
 */
export function planNumberSession(
  progress: ProgressMap,
  rng: () => number = Math.random,
  limit: number = NUMBERS_IN_PROGRESS,
): NumberShow[] {
  return planSkillSession({
    items: NUMBER_ITEMS,
    stages: NUMBER_STAGES,
    progress,
    rng,
    limit,
    reviewModes: NUMBER_REVIEW_MODES,
    pickValue,
  }) as NumberShow[];
}

const NUMBER_RETRY: RetryModes = {
  retryMode: (mode) => (mode === "choice" ? "typed" : mode === "intro" ? "choice" : mode),
  fillerModes: ["choice", "reading"],
};

/** Ошибка — число вернётся чуть позже (см. withRetry движка). */
export function withRetry(queue: NumberShow[], index: number, show: NumberShow): NumberShow[] {
  return engineWithRetry(queue, index, show, NUMBER_RETRY);
}

/** Ответ цифрами: пробелы и точки-разделители не важны. */
export function checkDigits(input: string, value: number): boolean {
  const cleaned = input.replace(/[\s.,]/g, "");
  return /^\d+$/.test(cleaned) && Number(cleaned) === value;
}

/** Правильная запись числа словами для задания. */
export function answerText(item: NumberItem, value: number): string {
  return numberToLt(value, item.kind === "feminine");
}

/** Что звучит в задании «на слух»: у женской формы — вместе со словом. */
export function spokenText(item: NumberItem, value: number): string {
  const text = answerText(item, value);
  const example = item.kind === "feminine" ? FEMININE_EXAMPLES[value] : undefined;
  return example ? `${text} ${example.lt}` : text;
}

/** Три неверных варианта к выбору: ближайшие по смыслу ошибки. */
export function choiceOptions(
  item: NumberItem,
  value: number,
  rng: () => number,
): { options: string[]; correct: number } {
  const right = answerText(item, value);
  const candidates: string[] = [];
  if (item.kind === "feminine") {
    candidates.push(numberToLt(value));
    for (const n of shuffle([1, 2, 4, 5, 6, 7, 8, 9], rng)) candidates.push(numberToLt(n, true));
  } else if (item.kind === "range") {
    const unit = value % 10;
    const base = value - unit;
    for (const u of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng)) candidates.push(numberToLt(base + u));
    if (value > 100) {
      candidates.unshift(numberToLt(value > 200 ? value - 100 : value + 100));
    }
  } else {
    const exact = NUMBER_ITEMS.filter((i) => i.kind === "exact" && i.value !== value);
    for (const other of shuffle(exact.filter((i) => i.stage === item.stage), rng)) {
      candidates.push(numberToLt(other.value));
    }
    // у ступени мало чисел (1000) — берём соседние
    for (const other of shuffle(exact, rng)) candidates.push(numberToLt(other.value));
  }
  const wrong = [...new Set(candidates)].filter((c) => c !== right).slice(0, 3);
  const options = shuffle([right, ...wrong], rng);
  return { options, correct: options.indexOf(right) };
}

let allNumberTexts: Map<string, number> | null = null;

function squash(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Ответ словами. Опечатку прощаем, но если написано другое настоящее
 * число («septyni» вместо «septynios», «trisdešimt» вместо «trylika») —
 * это ошибка, а не опечатка.
 */
export function checkNumberWords(input: string, expected: string): TypedVerdict {
  if (!allNumberTexts) {
    allNumberTexts = new Map();
    for (let n = 1; n <= 1000; n++) {
      allNumberTexts.set(numberToLt(n), n);
      allNumberTexts.set(numberToLt(n, true), n);
    }
  }
  const a = squash(input);
  const e = squash(expected);
  if (a !== e && allNumberTexts.has(a)) return "wrong";
  return checkLtAnswer(a, e, { dictionary: [...NUMBER_DICTIONARY] });
}
