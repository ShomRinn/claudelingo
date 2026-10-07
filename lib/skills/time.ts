import { numberToLt } from "./numbers";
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
 * Тренажёр «Дни и время»: дни недели и как называть время — по-разговорному
 * (pusė šešių, be dvidešimties šešios), «во сколько» (trečią valandą,
 * pusę trijų), официально (septyniolikta valanda) и как на табло
 * (septyniolika dvidešimt).
 *
 * Единица учёбы — час целиком: порядковая форма (trečia), родительная
 * (trijų) и винительная (trečią) учатся вместе, потому что из них
 * собираются все выражения про этот час. Поэтому время в заданиях каждый
 * раз другое, а учится одно и то же.
 *
 * Час — valanda, слово женского рода, поэтому числа при нём женские:
 * «dvidešimt pirma valanda» (официально), «dvidešimt viena trisdešimt» (на
 * табло), «be dvidešimties šešios». Час дня всегда порядковый: pirma,
 * pirmos, pirmą — «viena valanda» значит «один час длительности».
 */

export type DayWord = { code: string; lt: string; ru: string; acc: string; accRu: string };

export const DAYS: DayWord[] = [
  { code: "pirm", lt: "pirmadienis", ru: "понедельник", acc: "pirmadienį", accRu: "в понедельник" },
  { code: "antr", lt: "antradienis", ru: "вторник", acc: "antradienį", accRu: "во вторник" },
  { code: "trec", lt: "trečiadienis", ru: "среда", acc: "trečiadienį", accRu: "в среду" },
  { code: "ketv", lt: "ketvirtadienis", ru: "четверг", acc: "ketvirtadienį", accRu: "в четверг" },
  { code: "penk", lt: "penktadienis", ru: "пятница", acc: "penktadienį", accRu: "в пятницу" },
  { code: "sest", lt: "šeštadienis", ru: "суббота", acc: "šeštadienį", accRu: "в субботу" },
  { code: "sekm", lt: "sekmadienis", ru: "воскресенье", acc: "sekmadienį", accRu: "в воскресенье" },
  { code: "savg", lt: "savaitgalis", ru: "выходные", acc: "savaitgalį", accRu: "на выходных" },
];

export type OftenWord = { code: string; lt: string; ru: string };

export const OFTEN: OftenWord[] = [
  { code: "siandien", lt: "šiandien", ru: "сегодня" },
  { code: "rytoj", lt: "rytoj", ru: "завтра" },
  { code: "vakar", lt: "vakar", ru: "вчера" },
  { code: "kasdien", lt: "kasdien", ru: "каждый день" },
  { code: "daznai", lt: "dažnai", ru: "часто" },
  { code: "retai", lt: "retai", ru: "редко" },
  { code: "kartais", lt: "kartais", ru: "иногда" },
  { code: "visada", lt: "visada", ru: "всегда" },
  { code: "niekada", lt: "niekada", ru: "никогда" },
  { code: "ryto", lt: "ryto", ru: "утра (aštuonios ryto — 8 утра)" },
  { code: "vakaro", lt: "vakaro", ru: "вечера (devynios vakaro — 9 вечера)" },
  { code: "nakties", lt: "nakties", ru: "ночи (pirma nakties — час ночи)" },
  { code: "popietu", lt: "po pietų", ru: "после обеда (примерно 12–18)" },
  { code: "priespietus", lt: "prieš pietus", ru: "до обеда (утром)" },
];

/** Порядковые часы: «который час» и официальное время. */
const ORDINAL = [
  "",
  "pirma",
  "antra",
  "trečia",
  "ketvirta",
  "penkta",
  "šešta",
  "septinta",
  "aštunta",
  "devinta",
  "dešimta",
  "vienuolikta",
  "dvylikta",
  "trylikta",
  "keturiolikta",
  "penkiolikta",
  "šešiolikta",
  "septyniolikta",
  "aštuoniolikta",
  "devyniolikta",
  "dvidešimta",
  "dvidešimt pirma",
  "dvidešimt antra",
  "dvidešimt trečia",
  "dvidešimt ketvirta",
];

/** Винительный: «во сколько» — pirmą valandą. */
const ACCUSATIVE = [
  "",
  "pirmą",
  "antrą",
  "trečią",
  "ketvirtą",
  "penktą",
  "šeštą",
  "septintą",
  "aštuntą",
  "devintą",
  "dešimtą",
  "vienuoliktą",
  "dvyliktą",
];

/** Родительный часа: pusė šešių, pusė pirmos, penkiolika po penkių. */
const GENITIVE = [
  "",
  "pirmos",
  "dviejų",
  "trijų",
  "keturių",
  "penkių",
  "šešių",
  "septynių",
  "aštuonių",
  "devynių",
  "dešimties",
  "vienuolikos",
  "dvylikos",
];

/** Родительный минут: be penkiolikos dvylika. */
export const MINUTE_GENITIVE: Record<number, string> = {
  5: "penkių",
  10: "dešimties",
  15: "penkiolikos",
  20: "dvidešimties",
  25: "dvidešimt penkių",
};

export function ordinalHour(h: number): string {
  return ORDINAL[h];
}
export function genitiveHour(h: number): string {
  return GENITIVE[to12(h)];
}
export function accusativeHour(h: number): string {
  return ACCUSATIVE[to12(h)];
}

/** 24 → 12 на циферблате. */
export function to12(h: number): number {
  const x = h % 12;
  return x === 0 ? 12 : x;
}

/** Час при «be …»: для часа дня говорят «pirma», а не «viena». */
function hourAfterBe(h12: number): string {
  return h12 === 1 ? "pirma" : numberToLt(h12, true);
}

export type TimeStyle =
  | "exact"
  | "when"
  | "half"
  | "whenHalf"
  | "past"
  | "to"
  | "official"
  | "digital";

/**
 * Время словами. exact — «trečia valanda», when — «trečią valandą»,
 * half — «pusė šešių» (5:30), whenHalf — «pusę šešių» (в полшестого),
 * past — «penkiolika po penkių» (5:15), to — «be dvidešimties šešios»
 * (5:40), official — «septyniolikta valanda», digital — как на табло.
 *
 * Для half/whenHalf hour — это ЦЕЛЬ («pusė šešių» → hour 6), для
 * остальных — час, который показывают часы.
 */
export function timePhrase(hour: number, minutes: number, style: TimeStyle): string {
  switch (style) {
    case "exact":
      return `${ordinalHour(to12(hour))} valanda`;
    case "when":
      return `${accusativeHour(hour)} valandą`;
    case "half":
      return `pusė ${genitiveHour(hour)}`;
    case "whenHalf":
      return `pusę ${genitiveHour(hour)}`;
    case "past":
      return `${numberToLt(minutes, true)} po ${genitiveHour(hour)}`;
    case "to":
      return `be ${MINUTE_GENITIVE[60 - minutes]} ${hourAfterBe(to12(hour + 1))}`;
    case "official":
      return `${ordinalHour(hour === 0 ? 24 : hour)} valanda`;
    case "digital":
      // ровный час на табло читают порядковым: «septyniolikta valanda»
      if (minutes === 0) return timePhrase(hour, 0, "official");
      return `${numberToLt(hour === 0 ? 24 : hour, true)} ${numberToLt(minutes, true)}`;
  }
}

/** Полный вариант с «minutės»: «penkios minutės po vienos» тоже верно. */
export function phraseVariants(hour: number, minutes: number, style: TimeStyle): string[] {
  const main = timePhrase(hour, minutes, style);
  if (style === "past") {
    const word = minutes === 5 || minutes === 25 ? "minutės" : "minučių";
    return [main, main.replace(" po ", ` ${word} po `)];
  }
  if (style === "to") {
    // «be penkiolikos minučių šešios» — тоже верно
    return [main, main.replace(/^be (\S+(?: \S+)?) /, "be $1 minučių ")];
  }
  return [main];
}

/** Как это время выглядит на часах: «5:30». */
export function clockText(hour: number, minutes: number): string {
  return `${hour}:${String(minutes).padStart(2, "0")}`;
}

export const TIME_STAGES: SkillStage[] = [
  { index: 0, title: "Дни недели" },
  { index: 1, title: "Когда и как часто" },
  { index: 2, title: "Который час" },
  { index: 3, title: "Без скольких" },
  { index: 4, title: "Официально: 13–24" },
];

export type TimeItem = SkillItem &
  (
    | { kind: "day"; day: DayWord }
    | { kind: "often"; word: OftenWord }
    | { kind: "hour"; hour: number }
    | { kind: "mingen"; minutes: number }
    | { kind: "official"; hour: number }
  );

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export function buildTimeItems(): TimeItem[] {
  const items: DistributiveOmit<TimeItem, "id">[] = [
    ...DAYS.map((day) => ({ key: `t:d-${day.code}`, stage: 0, kind: "day" as const, day })),
    ...OFTEN.map((word) => ({ key: `t:o-${word.code}`, stage: 1, kind: "often" as const, word })),
  ];
  for (let h = 1; h <= 12; h++) items.push({ key: `t:h-${h}`, stage: 2, kind: "hour", hour: h });
  for (const m of [5, 10, 15, 20, 25]) {
    items.push({ key: `t:m-${m}`, stage: 3, kind: "mingen", minutes: m });
  }
  for (let h = 13; h <= 24; h++) items.push({ key: `t:x-${h}`, stage: 4, kind: "official", hour: h });
  return items.map((item, i) => ({ ...item, id: i + 1 }) as TimeItem);
}

export type TimeShow = SkillShow<TimeItem>;

export const TIME_IN_PROGRESS = 5;

export function timeStages(items: TimeItem[], progress: ProgressMap): StageSummary[] {
  return summarizeStages(TIME_STAGES, items, progress);
}

/** Минуты официального времени на табло (ровный час — отдельно). */
const DIGITAL_MINUTES = [10, 15, 20, 30, 40, 45, 50];

/**
 * value задания — минуты: 0 (ровно), 30 (половина) или 5…25 (после
 * часа). Час берётся из самой единицы, поэтому задание всегда тренирует
 * её форму.
 */
function pickTimeValue(item: TimeItem, rng: () => number): number {
  const pick = <T,>(list: T[]) => list[Math.floor(rng() * list.length)];
  switch (item.kind) {
    case "hour":
      return pick([0, 0, 30, 30, 5, 10, 15, 20, 25]);
    case "mingen":
      return 60 - item.minutes;
    case "official":
      // минуты табло ставит планировщик (только для диктанта)
      return 0;
    default:
      return 0;
  }
}

export function minutesOf(show: TimeShow): number {
  // «как на табло» бывает только в диктанте: если режим сменился
  // (повтор после ошибки, прослойка, отказ озвучки) — час снова ровный
  if (show.item.kind === "official" && show.mode !== "dictation") return 0;
  return show.value;
}

/** Час, который показывают часы (у «pusė šešių» это 5, а не 6). */
export function clockHourOf(show: TimeShow): number {
  const item = show.item;
  const m = minutesOf(show);
  if (item.kind === "hour") return m === 30 ? to12(item.hour + 11) : item.hour;
  if (item.kind === "mingen") return to12(show.uid % 12 || 12);
  if (item.kind === "official") return item.hour;
  return 0;
}

export function styleOf(show: TimeShow): TimeStyle {
  const m = minutesOf(show);
  switch (show.item.kind) {
    case "hour":
      if (m === 0) return show.mode === "when" ? "when" : "exact";
      if (m === 30) return show.mode === "when" ? "whenHalf" : "half";
      return "past";
    case "mingen":
      return "to";
    case "official":
      return m === 0 ? "official" : "digital";
    default:
      return "exact";
  }
}

/** Час, от которого строится фраза: у «pusė šešių» это шесть. */
function phraseHourOf(show: TimeShow): number {
  const item = show.item;
  if (item.kind === "hour") return item.hour;
  if (item.kind === "official") return item.hour;
  return clockHourOf(show);
}

export function phraseOf(show: TimeShow): string {
  return timePhrase(phraseHourOf(show), minutesOf(show), styleOf(show));
}

/** Все ответы, которые считаются верными. */
export function acceptedPhrases(show: TimeShow): string[] {
  return phraseVariants(phraseHourOf(show), minutesOf(show), styleOf(show));
}

export const TIME_REVIEW_MODES = ["choice", "typed", "third", "fourth"];

export function planTimeSession(
  items: TimeItem[],
  progress: ProgressMap,
  rng: () => number = Math.random,
  limit: number = TIME_IN_PROGRESS,
): TimeShow[] {
  const shows = planSkillSession({
    items,
    stages: TIME_STAGES,
    progress,
    rng,
    limit,
    reviewModes: TIME_REVIEW_MODES,
    // у часов со стрелками третий шаг знакомства — поставить стрелки
    freshMode: (mode, item) =>
      mode === "dictation" && (item.kind === "hour" || item.kind === "mingen") ? "clock" : mode,
    pickValue: pickTimeValue,
  });
  return shows.map((s, i) => {
    const kind = s.item.kind;
    const word = kind === "day" || kind === "often";
    let mode = s.mode;
    if (mode === "third") mode = word || kind === "official" ? "dictation" : "clock";
    if (mode === "fourth") {
      mode = kind === "day" ? "when" : kind === "often" ? "meaning" : kind === "hour" ? "when" : "typed";
    }
    let value = s.value;
    if (kind === "official") {
      // порядковая форма — главное в этой ступени: на табло время читаем
      // только в диктанте, остальные задания идут ровным часом
      value = mode === "dictation" && s.item.hour !== 24 ? DIGITAL_MINUTES[i % DIGITAL_MINUTES.length] : 0;
    }
    // «во сколько» бывает только у ровного часа и половины
    if (mode === "when" && kind === "hour" && value !== 0 && value !== 30) value = 0;
    return { ...s, mode, value };
  });
}

const TIME_RETRY: RetryModes = {
  retryMode: (mode) =>
    mode === "choice" ? "typed" : mode === "meaning" || mode === "intro" ? "choice" : mode,
  fillerModes: ["choice"],
};

export function withTimeRetry(queue: TimeShow[], index: number, show: TimeShow): TimeShow[] {
  return engineWithRetry(queue, index, show, TIME_RETRY);
}

/** Что звучит в задании. */
export function timeAudioText(show: TimeShow): string | null {
  const heard = show.mode === "intro" || show.mode === "dictation" || show.mode === "clock";
  if (!heard) return null;
  if (show.item.kind === "day") return show.item.day.lt;
  if (show.item.kind === "often") return show.item.word.lt;
  return phraseOf(show);
}

function squash(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function strip(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "");
}

/** Все выражения времени — «другое настоящее время» не должно пройти. */
function allTimePhrases(): Set<string> {
  const out = new Set<string>();
  for (let h = 1; h <= 24; h++) {
    out.add(timePhrase(h, 0, "exact"));
    out.add(timePhrase(h, 0, "official"));
    if (h <= 12) {
      out.add(timePhrase(h, 0, "when"));
      out.add(timePhrase(h, 30, "half"));
      out.add(timePhrase(h, 30, "whenHalf"));
      for (const m of [5, 10, 15, 20, 25]) {
        for (const v of phraseVariants(h, m, "past")) out.add(v);
        out.add(timePhrase(h, 60 - m, "to"));
      }
    }
    for (const m of DIGITAL_MINUTES) out.add(timePhrase(h, m, "digital"));
  }
  return out;
}

/**
 * Частые неверные формы: кардинал вместо порядкового («dvylika valanda»),
 * кардинал вместо родительного («pusė penki»), порядковое на табло
 * («septyniolikta dvidešimt»), чужой падеж слова valanda. Это не
 * опечатки — именно эти формы и учатся, поэтому они считаются ошибкой.
 */
function numberForms(): Map<string, string[]> {
  const groups: string[][] = [];
  for (let h = 1; h <= 24; h++) {
    const forms = [ordinalHour(h), numberToLt(h), numberToLt(h, true)];
    if (h <= 12) forms.push(accusativeHour(h), genitiveHour(h));
    groups.push([...new Set(forms.filter(Boolean))]);
  }
  for (let m = 5; m <= 55; m += 5) {
    groups.push([...new Set([numberToLt(m), numberToLt(m, true), MINUTE_GENITIVE[m]].filter(Boolean))]);
  }
  groups.push(["valanda", "valandą", "valandos", "valandų", "valandas"]);
  groups.push(["pusė", "pusę", "pusės"]);
  const map = new Map<string, string[]>();
  for (const group of groups) {
    for (const word of group) {
      map.set(word, [...new Set([...(map.get(word) ?? []), ...group.filter((x) => x !== word)])]);
    }
  }
  return map;
}

function confusableForms(real: Set<string>): Set<string> {
  const forms = numberForms();
  // длинные формы сначала: «dvidešimt penkios» важнее, чем «penkios»
  const words = [...forms.keys()].sort((a, b) => b.length - a.length);
  const out = new Set<string>();
  for (const phrase of real) {
    for (const word of words) {
      const re = new RegExp(`(^|\\s)${word}($|\\s)`, "u");
      if (!re.test(phrase)) continue;
      for (const other of forms.get(word) ?? []) {
        out.add(phrase.replace(re, (m, a, b) => `${a}${other}${b}`));
      }
    }
  }
  for (const phrase of real) out.delete(phrase);
  return out;
}

let phraseCache: Set<string> | null = null;
let confusableCache: Set<string> | null = null;

/**
 * Ответ-время. Литовских букв на обычной клавиатуре нет — ответ без
 * диакритики засчитывается с предупреждением. Другое настоящее время или
 * не та форма числа — ошибка. Одна опечатка в длинном ответе прощается.
 */
export function checkTimeAnswer(
  input: string,
  accepted: string | string[],
): "correct" | "typo" | "diacritic-warning" | "wrong" {
  const a = squash(input);
  if (a.length === 0) return "wrong";
  const list = (Array.isArray(accepted) ? accepted : [accepted]).map(squash);
  if (list.includes(a)) return "correct";
  if (list.some((e) => strip(e) === strip(a))) return "diacritic-warning";
  phraseCache ??= allTimePhrases();
  confusableCache ??= confusableForms(phraseCache);
  const others = new Set([...phraseCache, ...confusableCache].map(squash));
  for (const e of list) others.delete(e);
  if (others.has(a)) return "wrong";
  const closest = Math.min(...list.map((e) => distance(a, e)));
  if (list.some((e) => e.length > 6) && closest <= 1) return "typo";
  return "wrong";
}

function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return d[a.length][b.length];
}

/**
 * Ответ цифрами в диктанте официального времени: час сверяется точно
 * (вся ступень про 13–24), «17», «17:00», «17.00» — всё верно.
 */
export function checkTimeDigits(input: string, hour: number, minutes: number): boolean {
  const m = input.trim().match(/^(\d{1,2})(?:\s*[:.\s-]\s*(\d{1,2}))?$/);
  if (!m) return false;
  const h = Number(m[1]);
  const mm = m[2] === undefined ? 0 : Number(m[2]);
  if (mm > 59) return false;
  return h === hour && mm === minutes;
}

/**
 * Варианты к выбору. Отличаться они должны именно той формой, которая
 * учится: у «без скольких» — минутами, у остальных — часом.
 */
export function timeOptions(
  show: TimeShow,
  rng: () => number,
): { options: string[]; correct: number } {
  const right = phraseOf(show);
  const style = styleOf(show);
  const hour = phraseHourOf(show);
  const m = minutesOf(show);
  const near: string[] = [];
  if (style === "to") {
    for (const mm of [5, 10, 15, 20, 25]) near.push(timePhrase(hour, 60 - mm, "to"));
    for (const dh of [1, -1]) near.push(timePhrase(to12(hour + dh + 12), m, "to"));
  } else {
    const official = style === "official" || style === "digital";
    // у официального времени соседи ищутся внутри 13–24: «vienas dvidešimt»
    // ученику этой ступени не вариант
    const deltas = official ? [1, -1, 2, -2, 3, -3, 4, -4] : [1, -1, 2, -2, 3];
    for (const dh of deltas) {
      const hh = official ? hour + dh : to12(hour + dh + 12);
      if (official && (hh < 13 || hh > 24)) continue;
      // «24:30» не существует — в варианты такое не ставим
      if (official && hh === 24 && m !== 0) continue;
      near.push(timePhrase(hh, m, style));
    }
    if (style === "past") {
      for (const dm of [5, -5, 10]) {
        const mm = m + dm;
        if (mm >= 5 && mm <= 25) near.push(timePhrase(hour, mm, "past"));
      }
    }
  }
  const wrong = [...new Set(near)].filter((x) => x !== right).slice(0, 3);
  const options = shuffle([right, ...wrong], rng);
  return { options, correct: options.indexOf(right) };
}

/** Варианты для слов (дни, «как часто»). */
export function wordTimeOptions(
  item: TimeItem,
  side: "lt" | "ru",
  rng: () => number,
): { options: string[]; correct: number } {
  const pool: { lt: string; ru: string; key: string }[] =
    item.kind === "day"
      ? DAYS.map((d) => ({ lt: d.lt, ru: d.ru, key: d.code }))
      : OFTEN.map((o) => ({ lt: o.lt, ru: o.ru, key: o.code }));
  const mine = item.kind === "day" ? item.day.code : item.kind === "often" ? item.word.code : "";
  const right = pool.find((p) => p.key === mine)!;
  const others = shuffle(
    pool.filter((p) => p.key !== mine),
    rng,
  ).slice(0, 3);
  const options = shuffle([right, ...others], rng).map((p) => p[side]);
  return { options, correct: options.indexOf(right[side]) };
}
