import { SHOWS_PER_NEW_WORD, buildGraduatedQueue, type GraduationMode } from "../session";
import { isLearned, type LearnableWord } from "../learned";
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

export type Counters = LearnableWord;
export type ProgressMap = Map<string, Counters>;

/** Доля выученного, с которой открывается следующая ступень. */
export const STAGE_UNLOCK_SHARE = 0.8;
/** Сколько чисел учим одновременно. */
export const NUMBERS_IN_PROGRESS = 5;
/** Сколько выученных чисел подмешиваем в занятие для повторения. */
export const NUMBER_REVISION = 2;

function answered(progress: ProgressMap, item: NumberItem): number {
  return progress.get(item.key)?.answers_total ?? 0;
}

function learned(progress: ProgressMap, item: NumberItem): boolean {
  const c = progress.get(item.key);
  return c ? isLearned(c) : false;
}

export type StageSummary = NumberStage & {
  total: number;
  learned: number;
  inWork: number;
  unlocked: boolean;
};

export function stageSummaries(progress: ProgressMap): StageSummary[] {
  let previousOpen = true;
  return NUMBER_STAGES.map((stage) => {
    const items = NUMBER_ITEMS.filter((i) => i.stage === stage.index);
    const learnedCount = items.filter((i) => learned(progress, i)).length;
    const inWork = items.filter((i) => answered(progress, i) > 0 && !learned(progress, i)).length;
    const unlocked = previousOpen;
    previousOpen = unlocked && learnedCount >= Math.ceil(items.length * STAGE_UNLOCK_SHARE);
    return { ...stage, total: items.length, learned: learnedCount, inWork, unlocked };
  });
}

export type NumberMode = GraduationMode | "reading";
export const NUMBER_REVIEW_MODES: NumberMode[] = ["choice", "typed", "dictation", "reading"];

export type NumberShow = {
  /** уникальный id показа в очереди */
  uid: number;
  item: NumberItem;
  mode: NumberMode;
  /** конкретное число задания (для диапазона — случайное из него) */
  value: number;
};

function shuffle<T>(list: T[], rng: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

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
 * Занятие: числа в работе (по два показа), новые — до лимита
 * одновременно изучаемых (серия «знакомство → выбор → ввод → на слух»),
 * и пара выученных для повторения.
 */
export function planNumberSession(
  progress: ProgressMap,
  rng: () => number = Math.random,
  limit: number = NUMBERS_IN_PROGRESS,
): NumberShow[] {
  const open = new Set(stageSummaries(progress).filter((s) => s.unlocked).map((s) => s.index));
  const inWork = NUMBER_ITEMS.filter((i) => answered(progress, i) > 0 && !learned(progress, i));
  const fresh = NUMBER_ITEMS.filter((i) => open.has(i.stage) && answered(progress, i) === 0).slice(
    0,
    Math.max(0, limit - inWork.length),
  );
  const learnedItems = NUMBER_ITEMS.filter((i) => learned(progress, i));
  // показов одного числа не больше половины занятия — иначе их не развести
  // (одно новое число — это 4 показа подряд); добираем выученными
  const heaviest = fresh.length > 0 ? SHOWS_PER_NEW_WORD : inWork.length > 0 ? 2 : 0;
  const ownShows = fresh.length * SHOWS_PER_NEW_WORD + inWork.length * 2;
  const revisionCount = Math.min(
    learnedItems.length,
    inWork.length + fresh.length === 0
      ? 8
      : Math.max(NUMBER_REVISION, 2 * heaviest - 1 - ownShows),
  );
  const revision = shuffle(learnedItems, rng).slice(0, revisionCount);

  // числа в работе показываем дважды: одного показа за занятие мало,
  // чтобы серия верных ответов росла
  const reviews = shuffle([...inWork, ...inWork, ...revision], rng);
  let uid = 0;
  const wrap = (item: NumberItem) => ({ id: ++uid, item });
  const queue = buildGraduatedQueue(reviews.map(wrap), fresh.map(wrap), undefined, limit);
  const shows = queue.map((show, i): NumberShow => {
    const item = show.word.item;
    // второй показ того же числа в занятии — другим способом
    const mode: NumberMode =
      show.mode ?? NUMBER_REVIEW_MODES[(answered(progress, item) + item.id + i) % NUMBER_REVIEW_MODES.length];
    return { uid: i + 1, item, mode, value: pickValue(item, rng) };
  });
  return spreadOut(shows);
}

/**
 * Одно и то же число два раза подряд — не повторение, а копирование:
 * второй показ переносится на ближайшее место, где соседи другие (но не
 * раньше первого показа этого числа — знакомство идёт первым).
 */
export function spreadOut(shows: NumberShow[]): NumberShow[] {
  const out = [...shows];
  for (let i = 1; i < out.length; i++) {
    if (out[i].item.key !== out[i - 1].item.key) continue;
    const [moving] = out.splice(i, 1);
    const key = moving.item.key;
    const first = out.findIndex((s) => s.item.key === key);
    const fits = (p: number) =>
      p > first && out[p - 1]?.item.key !== key && out[p]?.item.key !== key;
    const candidates: number[] = [];
    for (let p = i + 1; p <= out.length; p++) candidates.push(p);
    for (let p = i - 1; p >= 1; p--) candidates.push(p);
    const at = candidates.find(fits);
    if (at !== undefined) {
      out.splice(at, 0, moving);
      continue;
    }
    // ставить некуда (пара в самом конце) — втягиваем между ними другое
    // число из начала занятия, не ломая порядок его собственных показов
    let pulled = false;
    for (let k = i - 2; k >= 0 && !pulled; k--) {
      const cand = out[k];
      if (cand.item.key === key) continue;
      if (out.slice(k + 1, i).some((x) => x.item.key === cand.item.key)) continue;
      if (k > 0 && out[k - 1].item.key === out[k + 1]?.item.key) continue;
      out.splice(k, 1);
      out.splice(i - 1, 0, cand, moving);
      pulled = true;
    }
    if (!pulled) out.splice(i, 0, moving);
  }
  return out;
}

/** Через сколько заданий возвращается число после ошибки. */
export const RETRY_GAP = 3;

/**
 * Ошибка — число вернётся чуть позже и будет засчитано уже там. Если его
 * повтор и так впереди, второй не добавляем (иначе в конце занятия они
 * копятся и идут подряд); вплотную к тому же числу не ставим. Если
 * впереди почти ничего не осталось, перед повтором встают другие числа
 * этого занятия: сразу после показа правильного ответа — это списывание.
 */
export function withRetry(queue: NumberShow[], index: number, show: NumberShow): NumberShow[] {
  const ahead = queue.slice(index + 1);
  if (ahead.some((s) => s.item.key === show.item.key)) return queue;
  let uid = Math.max(...queue.map((s) => s.uid));
  const retry: NumberShow = {
    ...show,
    uid: ++uid,
    mode: show.mode === "choice" ? "typed" : show.mode === "intro" ? "choice" : show.mode,
  };
  if (ahead.length < RETRY_GAP) {
    const others: NumberShow[] = [];
    for (let i = index - 1; i >= 0 && others.length < RETRY_GAP - ahead.length; i--) {
      const s = queue[i];
      if (s.item.key === show.item.key || others.some((o) => o.item.key === s.item.key)) continue;
      if (ahead.some((a) => a.item.key === s.item.key)) continue;
      others.push({ ...s, uid: ++uid, mode: others.length % 2 ? "reading" : "choice" });
    }
    return [...queue, ...others, retry];
  }
  let at = index + 1 + RETRY_GAP;
  const sameAt = (i: number) => queue[i]?.item.key === show.item.key;
  while (at < queue.length && (sameAt(at - 1) || sameAt(at))) at++;
  return [...queue.slice(0, at), retry, ...queue.slice(at)];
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
