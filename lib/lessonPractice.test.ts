import { describe, expect, it } from "vitest";
import { buildLessonPractice, type PracticeWord } from "./lessonPractice";
import { NOUN_FORM_KEYS } from "./morph/types";
import type { LessonContent } from "./lesson";

function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const LESSON: LessonContent = {
  grammar: "# Теория\n".padEnd(210, "x"),
  vocab: [
    { lt: "zodis1", ru: "слово-1", example: "Štai zodis1 mieste. — Вот слово в городе." },
    { lt: "zodis2", ru: "слово-2", example: "Aš matau zodis2 dabar. — Я вижу слово сейчас." },
    { lt: "zodis3", ru: "слово-3", example: "Čia yra zodis3 namuose. — Здесь слово дома." },
  ],
  exercises: [
    { type: "choice", question: "q1", options: ["a", "b", "c", "d"], correct: 0 },
    { type: "choice", question: "q2", options: ["a", "b", "c", "d"], correct: 1 },
    { type: "choice", question: "q3", options: ["a", "b", "c", "d"], correct: 2 },
    { type: "choice", question: "q4", options: ["a", "b", "c", "d"], correct: 3 },
    { type: "assemble", ru: "фраза 1", lt: "frazė viena", alternatives: [] },
    { type: "assemble", ru: "фраза 2", lt: "frazė dvi", alternatives: [] },
  ],
} as unknown as LessonContent;

function noun(id: number, lemma: string, audio = true): PracticeWord {
  return {
    id,
    lemma,
    ru: `перевод-${lemma}`,
    pos: "noun",
    audioUrl: audio ? `https://cdn/x${id}.mp3` : null,
    morphology: Object.fromEntries(NOUN_FORM_KEYS.map((k) => [k, `${lemma}-${k}`])),
  };
}

const WORDS = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => noun(i, `zodis${i}`));

describe("buildLessonPractice", () => {
  it("собирает ~25 заданий большинства типов из материала главы", () => {
    const items = buildLessonPractice(LESSON, WORDS, lcg(3));
    expect(items).toHaveLength(25); // 6 урочных + 19 кодогенерации
    const kinds = new Map<string, number>();
    for (const item of items) kinds.set(item.kind, (kinds.get(item.kind) ?? 0) + 1);
    expect(kinds.get("choice")).toBe(4);
    expect(kinds.get("assemble")).toBe(2);
    expect(kinds.get("typed")).toBe(3);
    expect(kinds.get("dictation")).toBe(3);
    expect(kinds.get("word-cloze")).toBe(3);
    expect(kinds.get("form-choice")).toBe(3);
    expect(kinds.get("ending")).toBe(3);
    expect(kinds.get("transform")).toBe(2);
    expect(kinds.get("cloze")).toBe(2);
  });

  it("все кодогенерированные задания — только из слов главы", () => {
    const ids = new Set(WORDS.map((w) => w.id));
    const items = buildLessonPractice(LESSON, WORDS, lcg(7));
    for (const item of items) {
      if (item.kind === "typed" || item.kind === "dictation") {
        expect(ids.has(item.word.wordId)).toBe(true);
      }
      if (item.kind === "word-cloze" && item.wordId !== null) {
        expect(ids.has(item.wordId)).toBe(true);
      }
      if (item.kind === "form-choice") expect(ids.has(item.exercise.wordId)).toBe(true);
      if (item.kind === "ending") expect(ids.has(item.exercise.wordId)).toBe(true);
      if (item.kind === "transform") expect(ids.has(item.task.wordId)).toBe(true);
      if (item.kind === "cloze") expect(ids.has(item.task.wordId)).toBe(true);
    }
  });

  it("типы чередуются: одинаковые не идут длинными блоками", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const items = buildLessonPractice(LESSON, WORDS, lcg(seed));
      for (let i = 1; i < items.length; i++) {
        expect(items[i].kind).not.toBe(items[i - 1].kind);
      }
    }
  });

  it("нехватка материала не ломает сессию: без озвучки и морфологии — меньше заданий", () => {
    const bare: PracticeWord[] = WORDS.map((w) => ({
      ...w,
      audioUrl: null,
      morphology: {},
    }));
    const items = buildLessonPractice(LESSON, bare, lcg(2));
    // 6 урочных + 3 typed + 3 word-cloze; диктант и морфология выпали
    expect(items).toHaveLength(12);
    expect(items.some((i) => i.kind === "dictation")).toBe(false);
    expect(items.some((i) => i.kind === "form-choice")).toBe(false);
  });
});
