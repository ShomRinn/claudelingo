import { describe, expect, it } from "vitest";
import { routeMistakes, weakCasesOf, type MistakeLike } from "./mistakeRouting";

const mk = (over: Partial<MistakeLike>): MistakeLike => ({
  id: 1,
  word_id: null,
  kind: "lexical",
  source: "dictation",
  payload: {},
  ...over,
});

describe("weakCasesOf", () => {
  it("вытаскивает падеж из targetKey и из ячеек таблицы", () => {
    expect(weakCasesOf({ targetKey: "vns_ko" })).toEqual(["ko"]);
    expect(
      weakCasesOf({ cells: [{ key: "vns_kam" }, { key: "dgs_kur" }, { key: "dgs_kam" }] }),
    ).toEqual(["kam", "kur"]);
    expect(weakCasesOf({})).toEqual([]);
    expect(weakCasesOf({ targetKey: "es_1sg" })).toEqual([]); // глагольная клетка — не падеж
  });
});

describe("routeMistakes", () => {
  it("лексические и диакритические — в карточки, морфологические — в дриллы, прочее — как раньше", () => {
    const routed = routeMistakes([
      mk({ id: 1, kind: "lexical", word_id: 5 }),
      mk({ id: 2, kind: "diacritic", word_id: 6 }),
      mk({ id: 3, kind: "morph", word_id: 7, payload: { lemma: "namas", targetKey: "vns_ko" } }),
      mk({ id: 4, kind: "other", source: "lesson-choice" }),
    ]);
    expect(routed.lexical.map((m) => m.id)).toEqual([1, 2]);
    expect(routed.other.map((m) => m.id)).toEqual([4]);
    expect(routed.morphTargets).toHaveLength(1);
    expect(routed.morphTargets[0]).toEqual({
      wordId: 7,
      lemma: "namas",
      weakCases: ["ko"],
      mistakeIds: [3],
    });
  });

  it("несколько morph-ошибок одного слова сливаются: падежи без дублей, все id", () => {
    const routed = routeMistakes([
      mk({ id: 1, kind: "morph", word_id: 7, payload: { lemma: "namas", targetKey: "vns_ko" } }),
      mk({ id: 2, kind: "morph", word_id: 7, payload: { lemma: "namas", targetKey: "dgs_ko" } }),
      mk({ id: 3, kind: "morph", word_id: 7, payload: { lemma: "namas", cells: [{ key: "vns_kur" }] } }),
      mk({ id: 4, kind: "morph", word_id: 9, payload: { lemma: "gatvė", targetKey: "vns_ka" } }),
    ]);
    expect(routed.morphTargets).toHaveLength(2);
    const namas = routed.morphTargets.find((t) => t.wordId === 7)!;
    expect(namas.weakCases).toEqual(["ko", "kur"]);
    expect(namas.mistakeIds).toEqual([1, 2, 3]);
  });

  it("morph без word_id не роняет и уходит в other", () => {
    const routed = routeMistakes([mk({ id: 1, kind: "morph", word_id: null })]);
    expect(routed.other).toHaveLength(1);
    expect(routed.morphTargets).toHaveLength(0);
  });
});
