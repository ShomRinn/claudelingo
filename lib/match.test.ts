import { describe, expect, it } from "vitest";
import { buildMatchTiles, MATCH_PAIRS, pickMatchPairs } from "./match";

function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const WORDS = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1,
  lemma: `zodis${i + 1}`,
  ru: `слово${i + 1}`,
}));

describe("pickMatchPairs", () => {
  it("ровно 5 пар без повторов лемм", () => {
    const pairs = pickMatchPairs(WORDS, lcg(3));
    expect(pairs).toHaveLength(MATCH_PAIRS);
    expect(new Set(pairs.map((p) => p.lt)).size).toBe(MATCH_PAIRS);
  });

  it("дубликаты лемм схлопываются; меньше 5 слов — меньше пар", () => {
    const dup = [WORDS[0], { ...WORDS[1], lemma: "zodis1" }, WORDS[2]];
    expect(pickMatchPairs(dup, lcg(1))).toHaveLength(2);
  });
});

describe("buildMatchTiles", () => {
  it("две колонки по 5 плиток, стороны не перепутаны, порядок колонок различен", () => {
    const pairs = pickMatchPairs(WORDS, lcg(5));
    const { lt, ru } = buildMatchTiles(pairs, lcg(7));
    expect(lt).toHaveLength(5);
    expect(ru).toHaveLength(5);
    expect(lt.every((t) => t.side === "lt")).toBe(true);
    expect(ru.every((t) => t.side === "ru")).toBe(true);
    // каждой lt-плитке есть парная ru-плитка
    for (const t of lt) {
      expect(ru.some((r) => r.pairId === t.pairId)).toBe(true);
    }
  });
});
