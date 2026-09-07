import { buildTranslationChoice, type TranslationChoice } from "./choiceOptions";
import { MATCH_PAIRS, pickMatchPairs, type MatchPair } from "./match";
import { pickFormExercises, type FormExercise, type FormWord } from "./morph/generate";
import { pickEndingExercises, type EndingExercise } from "./morph/ending";
import { pickTransformTasks, type TransformTask } from "./morph/transform";
import { pickClozeTasks, type ClozeTask } from "./morph/cloze";
import { blankLemmaForm, splitExample } from "./wordCloze";
import { isFormKeyCovered } from "./morph/covered";
import type { LessonPoolExercise } from "./lessonPool";

/**
 * Марафон: бесконечная линия заданий по пройденным темам. Каждый шаг —
 * случайный тип из всех доступных слову (перевод, ввод, диктант, сборка
 * по буквам, произношение, пропуск в примере, грамматические дриллы,
 * каждые несколько шагов — «собери пары»). Счёт — серия верных подряд.
 */

export type MarathonWord = FormWord & {
  example: string | null;
  audioUrl: string | null;
};

export type MarathonTask =
  | { type: "choice"; word: MarathonWord; choice: TranslationChoice }
  | { type: "typed-ru-lt"; word: MarathonWord }
  | { type: "typed-lt-ru"; word: MarathonWord }
  | { type: "dictation"; word: MarathonWord }
  | { type: "assemble"; word: MarathonWord }
  | { type: "speak"; word: MarathonWord }
  | { type: "word-cloze"; word: MarathonWord; sentence: string; ru: string; answer: string }
  | { type: "form-choice"; exercise: FormExercise }
  | { type: "ending"; exercise: EndingExercise }
  | { type: "transform"; task: TransformTask }
  | { type: "grammar-cloze"; task: ClozeTask }
  | { type: "lesson-choice"; exercise: Extract<LessonPoolExercise, { type: "choice" }> }
  | { type: "lesson-assemble"; exercise: Extract<LessonPoolExercise, { type: "assemble" }> }
  | { type: "match"; pairs: MatchPair[] };

/** Ключ урочного упражнения — для правила «не то же самое подряд». */
export function lessonKey(e: LessonPoolExercise): string {
  return e.type === "choice" ? `c:${e.question}` : `a:${e.lt}`;
}

/** «Собери пары» — каждые MATCH_EVERY шагов. */
export const MATCH_EVERY = 7;

function shuffle<T>(list: T[], rng: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function nextMarathonTask(args: {
  words: MarathonWord[];
  ruPool: string[];
  speech: boolean;
  /** слово прошлого задания — подряд не повторяем */
  lastWordId?: number | null;
  /** порядковый номер задания (для периодического match) */
  step: number;
  /** пройденные грамматические ключи: дриллы вне пройденного не выдаются */
  coveredKeys?: string[];
  /** упражнения уроков пройденных глав (конструкции и фразы) */
  lessonExercises?: LessonPoolExercise[];
  /** ключ прошлого урочного упражнения — то же подряд не выдаём */
  lastLessonKey?: string | null;
  rng?: () => number;
}): MarathonTask | null {
  const rng = args.rng ?? Math.random;
  const { words } = args;
  if (words.length === 0) return null;

  if (args.step > 0 && args.step % MATCH_EVERY === 0) {
    const pairs = pickMatchPairs(
      words.map((w) => ({ id: w.id, lemma: w.lemma, ru: w.ru })),
      rng,
    );
    if (pairs.length === MATCH_PAIRS) return { type: "match", pairs };
  }

  const pool = words.filter((w) => w.id !== args.lastWordId);
  const w = (pool.length > 0 ? pool : words)[
    Math.floor(rng() * (pool.length > 0 ? pool : words).length)
  ];
  const target = w.lemma.split("/")[0].trim();

  type Gen = () => MarathonTask | null;
  const gens: Gen[] = [];
  const push = (gen: Gen, weight: number) => {
    for (let i = 0; i < weight; i++) gens.push(gen);
  };

  push(() => {
    const choice = buildTranslationChoice(w.ru, args.ruPool, Math.floor(rng() * 1e9));
    return choice ? { type: "choice", word: w, choice } : null;
  }, 2);
  push(() => ({ type: "typed-ru-lt", word: w }), 2);
  push(() => ({ type: "typed-lt-ru", word: w }), 1);
  push(() => (w.audioUrl ? { type: "dictation", word: w } : null), 1);
  // сборка по буквам — только однословные леммы (фраза дала бы плитку-пробел)
  push(
    () => (target.length >= 4 && !target.includes(" ") ? { type: "assemble", word: w } : null),
    1,
  );
  if (args.speech) push(() => ({ type: "speak", word: w }), 1);
  push(() => {
    const split = w.example ? splitExample(w.example) : null;
    if (!split) return null;
    const blanked = blankLemmaForm(split.lt, w.lemma);
    return blanked
      ? { type: "word-cloze", word: w, sentence: blanked.sentence, ru: split.ru, answer: blanked.answer }
      : null;
  }, 1);
  // грамматика — по всему словарю, но только пройденные формы
  const covered = args.coveredKeys ? new Set(args.coveredKeys) : null;
  const keyOk = (...keys: string[]) =>
    !covered || keys.every((key) => isFormKeyCovered(key, covered));
  push(() => {
    const e = pickFormExercises(words, 1, rng)[0];
    return e && keyOk(e.targetKey) ? { type: "form-choice", exercise: e } : null;
  }, 1);
  push(() => {
    const e = pickEndingExercises(words, 1, rng)[0];
    return e && keyOk(e.targetKey) ? { type: "ending", exercise: e } : null;
  }, 1);
  push(() => {
    const t = pickTransformTasks(words, 1, rng)[0];
    return t && keyOk(t.fromKey, t.toKey) ? { type: "transform", task: t } : null;
  }, 1);
  push(() => {
    const t = pickClozeTasks(words, 1, rng)[0];
    return t && keyOk(t.targetKey) ? { type: "grammar-cloze", task: t } : null;
  }, 1);

  // конструкции и фразы из уроков — заметная доля марафона;
  // одно и то же упражнение два шага подряд не показываем
  const lessonPool = (args.lessonExercises ?? []).filter(
    (e) => lessonKey(e) !== args.lastLessonKey,
  );
  if (lessonPool.length > 0) {
    push(() => {
      const exercise = lessonPool[Math.floor(rng() * lessonPool.length)];
      return exercise.type === "choice"
        ? { type: "lesson-choice", exercise }
        : { type: "lesson-assemble", exercise };
    }, 2);
  }

  for (const gen of shuffle(gens, rng)) {
    const task = gen();
    if (task) return task;
  }
  return { type: "typed-ru-lt", word: w };
}
