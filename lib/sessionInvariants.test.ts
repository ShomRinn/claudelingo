import { describe, expect, it } from "vitest";
import {
  buildDailySession,
  DAILY_LESSON_CAP,
  type DailyItem,
  type DailyWord,
} from "./daily";
import { lessonKey, nextMarathonTask, type MarathonWord } from "./marathon";
import type { LessonPoolExercise } from "./lessonPool";
import { parseSavedDaily, serializeDaily } from "./dailySession";
import { CASES } from "./morph/types";
import type { MistakeLike } from "./mistakeRouting";

/**
 * Стресс-инварианты генерации сессий: сотни прогонов со смешанными
 * данными (слова с/без озвучки, морфологии, примеров; урочные
 * упражнения; ошибки) — ни одна сборка не должна дать битое задание.
 */

function paradigm(stem: string): Record<string, string> {
  const forms: Record<string, string> = {};
  for (const num of ["vns", "dgs"]) {
    for (const c of CASES) forms[`${num}_${c}`] = `${stem}-${num}-${c}`;
  }
  return forms;
}

function word(id: number): DailyWord & MarathonWord {
  // разный прогресс: новые, начатые и уже выученные — все ветки планировщика
  const answers = id % 5 === 0 ? 0 : (id % 4) + 1;
  const learned = id % 7 === 0;
  return {
    id,
    lemma: id % 4 === 0 ? `žodis${id} / žodė${id}` : `žodis${id}`,
    ru: `слово${id}`,
    pos: id % 2 === 0 ? "daiktavardis" : null,
    morphology: id % 2 === 0 ? paradigm(`žodis${id}`) : null,
    example: id % 3 === 0 ? `Čia yra žodis${id}. — Здесь слово${id}.` : null,
    audioUrl: id % 2 === 1 ? `https://x/${id}.mp3` : null,
    state: id % 5 === 0 ? "new" : "review",
    reps: id % 5,
    answers_total: learned ? 9 : answers,
    answers_correct: learned ? 9 : Math.max(0, answers - 1),
    correct_streak: learned ? 9 : Math.max(0, answers - 1),
    due: id % 3 !== 0,
  };
}

const WORDS = [
  ...Array.from({ length: 14 }, (_, i) => word(i + 1)),
  // фразовая лемма: допустима в переводах/диктантах, но не в сборке по буквам
  { ...word(15), lemma: "Labas rytas", ru: "доброе утро" },
];

const LESSONS: LessonPoolExercise[] = [
  { type: "choice", question: "Kas čia?", options: ["a", "b", "c", "d"], correct: 2 },
  { type: "choice", question: "Ar jis studentas?", options: ["taip", "ne", "gal", "o"], correct: 0 },
  { type: "assemble", ru: "Я студент", lt: "Aš esu studentas", alternatives: [] },
  { type: "assemble", ru: "Он не русский", lt: "Jis nėra rusas", alternatives: ["Nėra jis rusas"] },
];

const MISTAKES: MistakeLike[] = [
  {
    id: 1,
    word_id: null,
    kind: "other",
    source: "lesson-choice",
    payload: { question: "q", options: ["a", "b"], correct: 1 },
  },
];

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function checkItem(item: DailyItem) {
  switch (item.kind) {
    case "lesson-choice":
      expect(item.exercise.options.length).toBeGreaterThanOrEqual(2);
      expect(item.exercise.correct).toBeGreaterThanOrEqual(0);
      expect(item.exercise.correct).toBeLessThan(item.exercise.options.length);
      expect(item.exercise.question.length).toBeGreaterThan(0);
      break;
    case "lesson-assemble":
      expect(item.exercise.lt.length).toBeGreaterThan(0);
      expect(item.exercise.ru.length).toBeGreaterThan(0);
      break;
    case "word":
      expect(item.show.word.lemma.length).toBeGreaterThan(0);
      break;
    case "assemble-word":
      // фраза с пробелом дала бы невидимую плитку-пробел
      expect(item.word.lemma.split("/")[0].trim()).not.toContain(" ");
      break;
    case "match":
      expect(item.pairs.length).toBe(5);
      break;
    default:
      break;
  }
}

describe("инварианты сборки сессий", () => {
  it("тренировка дня: 300 прогонов без битых заданий, лимитов и дублей уроков", () => {
    for (let seed = 0; seed < 300; seed++) {
      const items = buildDailySession({
        dueWords: WORDS,
        mistakes: MISTAKES,
        sessionSize: 25,
        speech: seed % 2 === 0,
        coveredKeys: seed % 3 === 0 ? [] : ["ko", "dgs"],
        lessonExercises: LESSONS,
        wordsInProgress: 7 + (seed % 4),
        rng: mulberry(seed),
      });
      expect(items.length).toBeLessThanOrEqual(25 + 2); // extras не взрывают размер
      const lessonItems = items.filter(
        (i) => i.kind === "lesson-choice" || i.kind === "lesson-assemble",
      );
      expect(lessonItems.length).toBeLessThanOrEqual(DAILY_LESSON_CAP);
      const keys = lessonItems.map((i) =>
        lessonKey(i.kind === "lesson-choice" ? i.exercise : i.exercise),
      );
      expect(new Set(keys).size).toBe(keys.length); // дубликатов урока в сессии нет
      for (const item of items) checkItem(item);
      // сессия переживает сериализацию (localStorage) без потерь
      const restored = parseSavedDaily(
        serializeDaily(
          { items, dictionary: [], ruPool: [], index: 0, correctCount: 0, results: [] },
          1_000_000,
        ),
        1_000_100,
      );
      expect(restored?.items.length).toBe(items.length);
    }
  });

  it("марафон: 1000 шагов без null, битых заданий и урочных повторов подряд", () => {
    let lastLessonKey: string | null = null;
    for (let step = 0; step < 1000; step++) {
      const task = nextMarathonTask({
        words: WORDS,
        ruPool: WORDS.map((w) => w.ru),
        speech: step % 2 === 0,
        coveredKeys: [],
        lessonExercises: LESSONS,
        lastLessonKey,
        step,
        rng: mulberry(step),
      });
      expect(task).not.toBeNull();
      if (!task) continue;
      if (task.type === "lesson-choice" || task.type === "lesson-assemble") {
        const key = lessonKey(task.exercise);
        expect(key).not.toBe(lastLessonKey); // не то же упражнение подряд
        lastLessonKey = key;
        checkItem(
          task.type === "lesson-choice"
            ? { kind: "lesson-choice", exercise: task.exercise }
            : { kind: "lesson-assemble", exercise: task.exercise },
        );
      } else {
        lastLessonKey = null;
      }
      if (task.type === "choice") {
        expect(task.choice.options[task.choice.correct]).toBe(task.word.ru);
      }
      if (task.type === "dictation") expect(task.word.audioUrl).toBeTruthy();
      if (task.type === "assemble") {
        expect(task.word.lemma.split("/")[0].trim()).not.toContain(" ");
      }
      if (task.type === "speak") expect(step % 2 === 0).toBe(true); // только при поддержке речи
    }
  });

  it("пустые пулы не роняют сборку", () => {
    const items = buildDailySession({
      dueWords: [],
      mistakes: [],
      sessionSize: 25,
      coveredKeys: [],
      lessonExercises: [],
      rng: mulberry(1),
    });
    expect(items).toEqual([]);
    expect(
      nextMarathonTask({ words: [], ruPool: [], speech: false, step: 0, rng: mulberry(1) }),
    ).toBeNull();
  });
});

describe("инварианты ввода слов", () => {
  it("500 сборок: лимит слов в работе не превышается", () => {
    for (let seed = 0; seed < 500; seed++) {
      const limit = 7 + (seed % 4);
      const items = buildDailySession({
        dueWords: WORDS,
        mistakes: [],
        sessionSize: 15 + (seed % 3) * 10,
        speech: seed % 2 === 0,
        coveredKeys: [],
        lessonExercises: LESSONS,
        wordsInProgress: limit,
        rng: mulberry(seed),
      });
      const introduced = new Set(
        items.flatMap((i) => (i.kind === "word" && i.show.mode ? [i.show.word.id] : [])),
      );
      const inProgress = WORDS.filter(
        (w) => (w.answers_total ?? 0) > 0 && (w.correct_streak ?? 0) < 5,
      ).length;
      // новые входят только на свободные места
      expect(introduced.size).toBeLessThanOrEqual(Math.max(0, limit - inProgress));
    }
  });

  it("выученные не занимают мест и возвращаются лишь изредка", () => {
    let sessionsWithLearned = 0;
    const learnedIds = new Set(
      WORDS.filter((w) => (w.correct_streak ?? 0) >= 5 && (w.answers_total ?? 0) > 0).map(
        (w) => w.id,
      ),
    );
    expect(learnedIds.size).toBeGreaterThan(0);
    for (let seed = 0; seed < 200; seed++) {
      const items = buildDailySession({
        dueWords: WORDS,
        mistakes: [],
        sessionSize: 25,
        coveredKeys: [],
        lessonExercises: LESSONS,
        wordsInProgress: 8,
        rng: mulberry(seed),
      });
      const learnedShown = items.filter(
        (i) => i.kind === "word" && learnedIds.has(i.show.word.id),
      ).length;
      expect(learnedShown).toBeLessThanOrEqual(1); // максимум одно за сессию
      if (learnedShown > 0) sessionsWithLearned++;
    }
    // «иногда, но не часто»
    expect(sessionsWithLearned).toBeGreaterThan(10);
    expect(sessionsWithLearned).toBeLessThan(120);
  });

  it("сессия не пустеет, когда срочных повторов не осталось", () => {
    const noneDue = WORDS.map((w) => ({ ...w, due: false }));
    const items = buildDailySession({
      dueWords: noneDue,
      mistakes: [],
      sessionSize: 25,
      coveredKeys: [],
      lessonExercises: [],
      wordsInProgress: 8,
      rng: mulberry(3),
    });
    expect(items.filter((i) => i.kind === "word").length).toBeGreaterThan(0);
  });
});
