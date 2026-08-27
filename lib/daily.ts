import {
  buildGraduatedQueue,
  NEW_WORDS_PER_SESSION,
  type ShowItem,
} from "./session";
import { pickReviewMode, type ReviewMode } from "./modeScheduler";
import { pickFormExercises, type FormExercise, type FormWord } from "./morph/generate";
import { pickEndingExercises, type EndingExercise } from "./morph/ending";
import { pickTransformTasks, type TransformTask } from "./morph/transform";
import { pickClozeTasks, type ClozeTask } from "./morph/cloze";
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
};

export type DailyShow = ShowItem<DailyWord> & { schedMode?: ReviewMode };

export type DailyItem =
  | { kind: "word"; show: DailyShow }
  | { kind: "mistake"; mistake: MistakeLike }
  | { kind: "form-choice"; exercise: FormExercise }
  | { kind: "ending"; exercise: EndingExercise }
  | { kind: "transform"; task: TransformTask }
  | { kind: "cloze"; task: ClozeTask };

export const DAILY_MISTAKES_CAP = 5;
export const DAILY_GRAMMAR_CAP = 6;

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
  rng?: () => number;
}): DailyItem[] {
  const rng = args.rng ?? Math.random;
  const history = args.modeHistory ?? {};

  const mistakeItems: DailyItem[] = shuffle(args.mistakes, rng)
    .slice(0, DAILY_MISTAKES_CAP)
    .map((mistake) => ({ kind: "mistake", mistake }));

  const morphable = args.dueWords.filter((w) => w.morphology);
  const grammarItems: DailyItem[] = shuffle(
    [
      ...pickFormExercises(morphable, 2, rng).map(
        (exercise): DailyItem => ({ kind: "form-choice", exercise }),
      ),
      ...pickEndingExercises(morphable, 2, rng).map(
        (exercise): DailyItem => ({ kind: "ending", exercise }),
      ),
      ...pickTransformTasks(morphable, 1, rng).map(
        (task): DailyItem => ({ kind: "transform", task }),
      ),
      ...pickClozeTasks(morphable, 1, rng).map(
        (task): DailyItem => ({ kind: "cloze", task }),
      ),
    ],
    rng,
  ).slice(0, DAILY_GRAMMAR_CAP);

  const wordBudget = Math.max(0, args.sessionSize - mistakeItems.length - grammarItems.length);
  const fresh = args.dueWords.filter((w) => w.state === "new");
  const reviews = shuffle(
    args.dueWords.filter((w) => w.state !== "new"),
    rng,
  );
  // повторы — сколько влезает, остаток бюджета — тройками новых слов
  const reviewCount = Math.min(reviews.length, wordBudget);
  const freshCount = Math.min(
    Math.floor(Math.max(0, wordBudget - reviewCount) / 3),
    NEW_WORDS_PER_SESSION,
    fresh.length,
  );
  const shows: DailyShow[] = buildGraduatedQueue(
    reviews.slice(0, reviewCount),
    shuffle(fresh, rng).slice(0, freshCount),
  ).map((s) =>
    s.mode
      ? s
      : {
          ...s,
          schedMode: pickReviewMode({
            reps: s.word.reps ?? 0,
            lastMode: history[s.word.id] ?? null,
            hasAudio: Boolean(s.word.audioUrl),
            hasCloze: false,
          }),
        },
  );
  const wordItems: DailyItem[] = shows.map((show) => ({ kind: "word", show }));

  return weave(wordItems, [...mistakeItems, ...grammarItems], rng);
}
