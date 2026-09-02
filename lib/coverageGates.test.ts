import { describe, expect, it } from "vitest";
import { buildDailySession, type DailyItem, type DailyWord } from "./daily";
import { nextMarathonTask, type MarathonWord } from "./marathon";
import { buildDrillSeries } from "./morph/drill";
import { CASES } from "./morph/types";
import type { FormWord } from "./morph/generate";

/**
 * Регрессия «галининкас после урока про алфавит»: ни одна тренировка не
 * должна выдавать формы, которых нет в пройденной грамматике.
 */

function paradigm(stem: string): Record<string, string> {
  const forms: Record<string, string> = {};
  for (const num of ["vns", "dgs"]) {
    for (const c of CASES) forms[`${num}_${c}`] = `${stem}-${num}-${c}`;
  }
  return forms;
}

function noun(id: number): FormWord & DailyWord & MarathonWord {
  return {
    id,
    lemma: `zodis${id}`,
    ru: `слово${id}`,
    pos: "daiktavardis",
    morphology: paradigm(`zodis${id}`),
    example: null,
    audioUrl: null,
    state: "review",
    reps: 3,
  };
}

const NOUNS = Array.from({ length: 8 }, (_, i) => noun(i + 1));

/** Ключ формы допустим при пустой пройденной грамматике: только vns_kas. */
function keyAllowed(key: string): boolean {
  return key === "vns_kas";
}

function grammarKeysOf(item: DailyItem): string[] {
  switch (item.kind) {
    case "form-choice":
    case "ending":
      return [item.exercise.targetKey];
    case "transform":
      return [item.task.fromKey, item.task.toKey];
    case "cloze":
      return [item.task.targetKey];
    default:
      return [];
  }
}

describe("гейт пройденной грамматики", () => {
  it("тренировка дня с пустым coveredKeys не спрашивает падежи", () => {
    for (let seed = 0; seed < 30; seed++) {
      const rng = mulberry(seed);
      const items = buildDailySession({
        dueWords: NOUNS,
        mistakes: [],
        sessionSize: 25,
        coveredKeys: [],
        rng,
      });
      for (const item of items) {
        for (const key of grammarKeysOf(item)) {
          expect(keyAllowed(key), `непройденный ключ ${key} в ${item.kind}`).toBe(true);
        }
      }
    }
  });

  it("без списка coveredKeys фильтра нет (совместимость)", () => {
    const rng = mulberry(7);
    const items = buildDailySession({ dueWords: NOUNS, mistakes: [], sessionSize: 25, rng });
    expect(items.length).toBeGreaterThan(0);
  });

  it("марафон с пустым coveredKeys не выдаёт грамматику вне пройденного", () => {
    for (let seed = 0; seed < 200; seed++) {
      const task = nextMarathonTask({
        words: NOUNS,
        ruPool: NOUNS.map((w) => w.ru),
        speech: false,
        step: seed,
        coveredKeys: [],
        rng: mulberry(seed),
      });
      if (!task) continue;
      const keys =
        task.type === "form-choice" || task.type === "ending"
          ? [task.exercise.targetKey]
          : task.type === "transform"
            ? [task.task.fromKey, task.task.toKey]
            : task.type === "grammar-cloze"
              ? [task.task.targetKey]
              : [];
      for (const key of keys) {
        expect(keyAllowed(key), `непройденный ключ ${key} в ${task.type}`).toBe(true);
      }
    }
  });

  it("дрилл с пустым covered берёт только именительный без мн. ч.", () => {
    for (let seed = 0; seed < 40; seed++) {
      const series = buildDrillSeries(NOUNS, 8, mulberry(seed), new Set());
      if (!series) continue;
      expect(series.template.caseKey).toBe("kas");
      for (const item of series.items) expect(item.targetKey).toBe("vns_kas");
    }
  });

  it("дрилл с пройденным родительным может дриллить ko, но не остальные", () => {
    const covered = new Set(["ko"]);
    for (let seed = 0; seed < 40; seed++) {
      const series = buildDrillSeries(NOUNS, 8, mulberry(seed), covered);
      if (!series) continue;
      expect(["kas", "ko"]).toContain(series.template.caseKey);
    }
  });
});

/** Детерминированный ГПСЧ для воспроизводимости прогонов. */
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
