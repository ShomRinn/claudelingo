import {
  buildGraduatedQueue,
  NEW_WORDS_PER_SESSION,
  SHOWS_PER_NEW_WORD,
  type ShowItem,
} from "./session";
import { MATCH_PAIRS, pickMatchPairs, type MatchPair } from "./match";
import { pickReviewMode, type ReviewMode } from "./modeScheduler";
import { pickFormExercises, type FormExercise, type FormWord } from "./morph/generate";
import { pickEndingExercises, type EndingExercise } from "./morph/ending";
import { pickTransformTasks, type TransformTask } from "./morph/transform";
import { pickClozeTasks, type ClozeTask } from "./morph/cloze";
import { isFormKeyCovered } from "./morph/covered";
import { blankLemmaForm, splitExample } from "./wordCloze";
import type { LessonPoolExercise } from "./lessonPool";
import type { MistakeLike } from "./mistakeRouting";

/**
 * Ежедневная смешанная сессия (шаг 53): новые слова (порция) + due-карточки
 * FSRS + очередь ошибок + грамматические дриллы, вплетённые друг в друга.
 */

export type DailyWord = FormWord & {
  audioUrl: string | null;
  example: string | null;
  state: string;
  reps: number;
  /** тема слова: новые слова вводятся связными блоками, а не вразнобой */
  topic?: string | null;
};

/** Есть ли пример, в котором слово реально находится (для cloze-режима). */
export function hasClozeExample(word: DailyWord): boolean {
  if (!word.example) return false;
  const split = splitExample(word.example);
  if (!split) return false;
  return blankLemmaForm(split.lt, word.lemma) !== null;
}

/**
 * Порядок ввода новых слов: связными тематическими блоками.
 * Сначала добираем тему, которую уже начали учить (её слова есть среди
 * повторов), потом идём темами по порядку появления в словаре, а внутри
 * темы — по порядку добавления. Случайная выборка из всей кучи давала
 * «внучка, почему, суббота» в одной сессии — учить так нечего.
 */
export function orderFreshWords<T extends { id: number; topic?: string | null }>(
  fresh: T[],
  started: T[],
): T[] {
  const topicOf = (w: T) => w.topic?.trim() || "";
  const startedTopics = new Set(started.map(topicOf));
  const groups = new Map<string, T[]>();
  for (const w of fresh) {
    const key = topicOf(w);
    const list = groups.get(key);
    if (list) list.push(w);
    else groups.set(key, [w]);
  }
  const rank = (topic: string) => {
    const list = groups.get(topic) ?? [];
    const firstId = Math.min(...list.map((w) => w.id));
    // начатая тема идёт первой: доучиваем блок, а не открываем новый
    return (startedTopics.has(topic) ? 0 : 1) * 1e9 + firstId;
  };
  return [...groups.keys()]
    .sort((a, b) => rank(a) - rank(b))
    .flatMap((topic) => [...(groups.get(topic) ?? [])].sort((a, b) => a.id - b.id));
}

export type DailyShow = ShowItem<DailyWord> & { schedMode?: ReviewMode };

export type DailyItem =
  | { kind: "word"; show: DailyShow }
  | { kind: "mistake"; mistake: MistakeLike }
  | { kind: "form-choice"; exercise: FormExercise }
  | { kind: "ending"; exercise: EndingExercise }
  | { kind: "transform"; task: TransformTask }
  | { kind: "cloze"; task: ClozeTask }
  | { kind: "match"; pairs: MatchPair[] }
  | { kind: "assemble-word"; word: DailyWord }
  | { kind: "speak"; word: DailyWord }
  | { kind: "lesson-choice"; exercise: Extract<LessonPoolExercise, { type: "choice" }> }
  | { kind: "lesson-assemble"; exercise: Extract<LessonPoolExercise, { type: "assemble" }> };

export const DAILY_MISTAKES_CAP = 5;
export const DAILY_GRAMMAR_CAP = 6;
export const DAILY_ASSEMBLE_CAP = 2;
export const DAILY_SPEAK_CAP = 2;
/** упражнения из уроков пройденных глав — конструкции, а не только слова */
export const DAILY_LESSON_CAP = 4;
/**
 * Сколько новых слов сессия вводит даже при завале повторами: без этого
 * резерва накопленные due-карточки съедают весь бюджет и добавленная
 * колода не начинает учиться вовсе.
 */
export const DAILY_FRESH_RESERVE = 2;

/**
 * Задание с ответом: карточка знакомства ответа не требует, поэтому в
 * счёт «зачтено X из Y» не входит — иначе 100% недостижимы.
 */
export function isGradedItem(item: DailyItem): boolean {
  return !(item.kind === "word" && item.show.mode === "intro");
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Вплетение extras в базовую последовательность БЕЗ переупорядочивания
 * базы: градуированные зазоры Pimsleur (п.50) сохраняются, а ошибки и
 * дриллы равномерно распределяются между показами слов.
 */
export function weave<T>(base: T[], extras: T[], rng: () => number = Math.random): T[] {
  if (extras.length === 0) return [...base];
  if (base.length === 0) return shuffle(extras, rng);
  const result: T[] = [];
  const step = (base.length + 1) / (extras.length + 1);
  let nextInsert = step;
  let extraIndex = 0;
  const mixedExtras = shuffle(extras, rng);
  base.forEach((item, i) => {
    result.push(item);
    while (extraIndex < mixedExtras.length && i + 1 >= Math.round(nextInsert)) {
      result.push(mixedExtras[extraIndex++]);
      nextInsert += step;
    }
  });
  while (extraIndex < mixedExtras.length) result.push(mixedExtras[extraIndex++]);
  return result;
}

/**
 * Сборка сессии. Приоритет: ошибки (≤5) и дриллы (≤6) — всегда, остаток
 * добивается показами слов (повторы, потом тройки новых) до sessionSize.
 */
export function buildDailySession(args: {
  dueWords: DailyWord[];
  mistakes: MistakeLike[];
  sessionSize: number;
  modeHistory?: Record<number, ReviewMode>;
  /** Web Speech доступен — можно выдавать задания «произнеси» */
  speech?: boolean;
  /** пройденные грамматические ключи: дриллы вне пройденного не выдаются */
  coveredKeys?: string[];
  /** упражнения уроков пройденных глав (конструкции и фразы) */
  lessonExercises?: LessonPoolExercise[];
  rng?: () => number;
}): DailyItem[] {
  const rng = args.rng ?? Math.random;
  const history = args.modeHistory ?? {};

  const mistakeItems: DailyItem[] = shuffle(args.mistakes, rng)
    .slice(0, DAILY_MISTAKES_CAP)
    .map((mistake) => ({ kind: "mistake", mistake }));

  // «собери пары» — обычное задание сессии (бывший разогрев)
  const matchPairs = pickMatchPairs(
    args.dueWords.map((w) => ({ id: w.id, lemma: w.lemma, ru: w.ru })),
    rng,
  );
  const matchItems: DailyItem[] =
    matchPairs.length === MATCH_PAIRS ? [{ kind: "match", pairs: matchPairs }] : [];

  // сборка слова по буквам и произношение — по не самым коротким
  // ОДНОСЛОВНЫМ леммам: фраза («Labas rytas») дала бы невидимую
  // плитку-пробел в сборке
  const richWords = shuffle(
    args.dueWords.filter((w) => {
      const target = w.lemma.split("/")[0].trim();
      return target.length >= 4 && !target.includes(" ");
    }),
    rng,
  );
  const assembleItems: DailyItem[] = richWords
    .slice(0, DAILY_ASSEMBLE_CAP)
    .map((word) => ({ kind: "assemble-word", word }));
  const speakItems: DailyItem[] = args.speech
    ? richWords.slice(DAILY_ASSEMBLE_CAP, DAILY_ASSEMBLE_CAP + DAILY_SPEAK_CAP).map(
        (word): DailyItem => ({ kind: "speak", word }),
      )
    : [];

  const morphable = args.dueWords.filter((w) => w.morphology);
  // формы вне пройденной грамматики не спрашиваем (галининкас после
  // урока про алфавит — реальный баг); без списка — фильтра нет
  const covered = args.coveredKeys ? new Set(args.coveredKeys) : null;
  const keyOk = (...keys: string[]) =>
    !covered || keys.every((key) => isFormKeyCovered(key, covered));
  const grammarItems: DailyItem[] = shuffle(
    [
      ...pickFormExercises(morphable, 2, rng)
        .filter((e) => keyOk(e.targetKey))
        .map((exercise): DailyItem => ({ kind: "form-choice", exercise })),
      ...pickEndingExercises(morphable, 2, rng)
        .filter((e) => keyOk(e.targetKey))
        .map((exercise): DailyItem => ({ kind: "ending", exercise })),
      ...pickTransformTasks(morphable, 1, rng)
        .filter((t) => keyOk(t.fromKey, t.toKey))
        .map((task): DailyItem => ({ kind: "transform", task })),
      ...pickClozeTasks(morphable, 1, rng)
        .filter((t) => keyOk(t.targetKey))
        .map((task): DailyItem => ({ kind: "cloze", task })),
    ],
    rng,
  ).slice(0, DAILY_GRAMMAR_CAP);

  const lessonItems: DailyItem[] = shuffle(args.lessonExercises ?? [], rng)
    .slice(0, DAILY_LESSON_CAP)
    .map((exercise) =>
      exercise.type === "choice"
        ? { kind: "lesson-choice", exercise }
        : { kind: "lesson-assemble", exercise },
    );

  const extraItems = [
    ...mistakeItems,
    ...grammarItems,
    ...matchItems,
    ...assembleItems,
    ...speakItems,
    ...lessonItems,
  ];
  const wordBudget = Math.max(0, args.sessionSize - extraItems.length);
  const fresh = args.dueWords.filter((w) => w.state === "new");
  const started = args.dueWords.filter((w) => w.state !== "new");
  const reviews = shuffle(started, rng);
  // место под новые слова резервируется ДО повторов: иначе очередь
  // просроченных карточек не пускает в сессию ни одного нового слова.
  // Но резерв не забирает больше половины показов: в короткой сессии
  // повторы важнее знакомства с новым.
  const freshByBudget = Math.floor(wordBudget / SHOWS_PER_NEW_WORD);
  const reservedWords = Math.min(
    fresh.length,
    DAILY_FRESH_RESERVE,
    freshByBudget,
    Math.max(1, Math.floor(freshByBudget / 2)),
  );
  const reviewCount = Math.min(
    reviews.length,
    Math.max(0, wordBudget - reservedWords * SHOWS_PER_NEW_WORD),
  );
  const freshCount = Math.min(
    Math.floor(Math.max(0, wordBudget - reviewCount) / SHOWS_PER_NEW_WORD),
    NEW_WORDS_PER_SESSION,
    fresh.length,
  );
  const shows: DailyShow[] = buildGraduatedQueue(
    reviews.slice(0, reviewCount),
    orderFreshWords(fresh, started).slice(0, freshCount),
  ).map((s) =>
    s.mode
      ? s
      : {
          ...s,
          schedMode: pickReviewMode({
            reps: s.word.reps ?? 0,
            lastMode: history[s.word.id] ?? null,
            hasAudio: Boolean(s.word.audioUrl),
            hasCloze: hasClozeExample(s.word),
          }),
        },
  );
  const wordItems: DailyItem[] = shows.map((show) => ({ kind: "word", show }));

  return weave(wordItems, extraItems, rng);
}
