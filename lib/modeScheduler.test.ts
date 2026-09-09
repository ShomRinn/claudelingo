import { describe, expect, it } from "vitest";
import { availableModes, pickReviewMode, REVIEW_MODES } from "./modeScheduler";

describe("availableModes", () => {
  it("без озвучки нет диктанта, без примера нет cloze", () => {
    expect(availableModes({ hasAudio: true, hasCloze: true })).toEqual([...REVIEW_MODES]);
    expect(availableModes({ hasAudio: false, hasCloze: true })).not.toContain("dictation");
    expect(availableModes({ hasAudio: true, hasCloze: false })).not.toContain("cloze");
  });
});

describe("pickReviewMode", () => {
  it("не повторяет последний режим", () => {
    for (const lastMode of REVIEW_MODES) {
      for (let reps = 0; reps < 12; reps++) {
        const mode = pickReviewMode({ reps, lastMode, hasAudio: true, hasCloze: true });
        expect(mode).not.toBe(lastMode);
      }
    }
  });

  it("со временем покрывает все доступные режимы", () => {
    const seen = new Set<string>();
    let lastMode: ReturnType<typeof pickReviewMode> | null = null;
    for (let reps = 0; reps < 20; reps++) {
      const mode = pickReviewMode({ reps, lastMode, hasAudio: true, hasCloze: true });
      seen.add(mode);
      lastMode = mode;
    }
    expect(seen.size).toBe(REVIEW_MODES.length);
  });

  it("единственный доступный режим допускает повтор (не зацикливается)", () => {
    const mode = pickReviewMode({
      reps: 5,
      lastMode: "choice",
      hasAudio: false,
      hasCloze: false,
    });
    expect(["choice", "typed-lt-ru", "typed-ru-lt"]).toContain(mode);
  });
});

describe("разные слова — разные форматы", () => {
  it("слова с одинаковым числом повторов не получают один и тот же режим", () => {
    // свежая колода: у всех слов поровну повторов
    const modes = new Set(
      Array.from({ length: 30 }, (_, i) =>
        pickReviewMode({ reps: 2, lastMode: null, hasAudio: true, hasCloze: true, seed: 100 + i }),
      ),
    );
    // раньше здесь был ровно один формат на всю сессию
    expect(modes.size).toBe(REVIEW_MODES.length);
  });

  it("каждое слово со временем проходит все форматы", () => {
    const seen = new Set<string>();
    for (let reps = 0; reps < REVIEW_MODES.length; reps++) {
      seen.add(pickReviewMode({ reps, lastMode: null, hasAudio: true, hasCloze: true, seed: 7 }));
    }
    expect(seen.size).toBe(REVIEW_MODES.length);
  });

  it("без материалов режимы не выдумываются", () => {
    for (let i = 0; i < 20; i++) {
      const mode = pickReviewMode({
        reps: i, lastMode: null, hasAudio: false, hasCloze: false, seed: 1000 + i,
      });
      expect(["choice", "typed-lt-ru", "typed-ru-lt"]).toContain(mode);
    }
  });
});
