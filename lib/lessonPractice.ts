import {
  pickFormExercises,
  type FormExercise,
  type FormWord,
} from "./morph/generate";
import { pickEndingExercises, type EndingExercise } from "./morph/ending";
import { pickTransformTasks, type TransformTask } from "./morph/transform";
import { pickClozeTasks, type ClozeTask } from "./morph/cloze";
import { interleaveByCase } from "./morph/targeted";
import { isFormKeyCovered } from "./morph/covered";
import { clozeFromLesson, type LessonContentStored, type WordClozeItem } from "./wordCloze";

/**
 * Практика урока (редизайн блока упражнений): вместо статичных 6 —
 * динамическая сессия ~25 заданий большинства типов, собранная кодом
 * из материала ЭТОЙ главы. LLM-часть (choice/assemble) — из кэша урока.
 */

export type PracticeWordRef = {
  wordId: number;
  lemma: string;
  ru: string;
  audioUrl: string | null;
};

export type PracticeItem =
  | { kind: "choice"; exercise: { question: string; options: string[]; correct: number } }
  | { kind: "assemble"; exercise: { ru: string; lt: string; alternatives?: string[] } }
  | { kind: "typed"; direction: "ru_lt" | "lt_ru"; word: PracticeWordRef }
  | { kind: "dictation"; word: PracticeWordRef }
  | { kind: "word-cloze"; item: WordClozeItem; wordId: number | null }
  | { kind: "form-choice"; exercise: FormExercise }
  | { kind: "ending"; exercise: EndingExercise }
  | { kind: "transform"; task: TransformTask }
  | { kind: "cloze"; task: ClozeTask };

export type PracticeWord = FormWord & { audioUrl: string | null };

/** Квоты типов: 6 из кэша урока + 19 кодогенерации = 25. */
export const PRACTICE_QUOTAS = {
  typed: 3,
  dictation: 3,
  wordCloze: 3,
  formChoice: 3,
  ending: 3,
  transform: 2,
  cloze: 2,
} as const;

function shuffle<T>(list: T[], rng: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function ref(word: PracticeWord): PracticeWordRef {
  return { wordId: word.id, lemma: word.lemma, ru: word.ru, audioUrl: word.audioUrl };
}

/**
 * Сессия практики главы. Типы, которым не хватает материала (нет озвучки,
 * нет морфологии), просто дают меньше заданий — сессия не ломается.
 * Задания чередуются по типам (interleaving, как в п.47).
 */
export function buildLessonPractice(
  lesson: LessonContentStored,
  words: PracticeWord[],
  rng: () => number = Math.random,
  /**
   * Пройденная грамматика (ключи из coveredGrammarKeys). Задания на формы,
   * которые программа ещё не вводила, в практику не попадают; undefined —
   * без ограничений (старое поведение, используется в тестах).
   */
  coveredGrammar?: Set<string>,
): PracticeItem[] {
  const allowed = (keys: string[]): boolean =>
    !coveredGrammar || keys.every((k) => isFormKeyCovered(k, coveredGrammar));
  // генерируем с запасом и режем: фильтр не должен съедать квоту там,
  // где допустимых форм хватает
  const OVERDRAW = 4;
  const items: PracticeItem[] = [];

  for (const e of lesson.exercises) {
    if (e.type === "choice") {
      items.push({
        kind: "choice",
        exercise: { question: e.question, options: e.options, correct: e.correct },
      });
    } else {
      items.push({
        kind: "assemble",
        exercise: { ru: e.ru, lt: e.lt, alternatives: e.alternatives },
      });
    }
  }

  const typedWords = shuffle(words, rng).slice(0, PRACTICE_QUOTAS.typed);
  typedWords.forEach((w, i) => {
    items.push({ kind: "typed", direction: i % 2 === 0 ? "ru_lt" : "lt_ru", word: ref(w) });
  });

  for (const w of shuffle(words.filter((w) => w.audioUrl), rng).slice(
    0,
    PRACTICE_QUOTAS.dictation,
  )) {
    items.push({ kind: "dictation", word: ref(w) });
  }

  const byLemma = new Map(words.map((w) => [w.lemma.trim().toLowerCase(), w.id]));
  for (const item of shuffle(clozeFromLesson(lesson), rng).slice(0, PRACTICE_QUOTAS.wordCloze)) {
    items.push({
      kind: "word-cloze",
      item,
      wordId: byLemma.get(item.lemma.trim().toLowerCase()) ?? null,
    });
  }

  for (const exercise of pickFormExercises(words, PRACTICE_QUOTAS.formChoice * OVERDRAW, rng)
    .filter((e) => allowed([e.targetKey]))
    .slice(0, PRACTICE_QUOTAS.formChoice)) {
    items.push({ kind: "form-choice", exercise });
  }
  for (const exercise of pickEndingExercises(words, PRACTICE_QUOTAS.ending * OVERDRAW, rng)
    .filter((e) => allowed([e.targetKey]))
    .slice(0, PRACTICE_QUOTAS.ending)) {
    items.push({ kind: "ending", exercise });
  }
  for (const task of pickTransformTasks(words, PRACTICE_QUOTAS.transform * OVERDRAW, rng)
    .filter((t) => allowed([t.fromKey, t.toKey]))
    .slice(0, PRACTICE_QUOTAS.transform)) {
    items.push({ kind: "transform", task });
  }
  for (const task of pickClozeTasks(words, PRACTICE_QUOTAS.cloze * OVERDRAW, rng)
    .filter((t) => allowed([`vns_${t.template.caseKey}`]))
    .slice(0, PRACTICE_QUOTAS.cloze)) {
    items.push({ kind: "cloze", task });
  }

  // чередование по типам: одинаковые задания не идут блоками
  return interleaveByCase(items, (item) => item.kind, rng);
}
