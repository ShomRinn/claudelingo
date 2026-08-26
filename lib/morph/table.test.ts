import { describe, expect, it } from "vitest";
import { pickPrefilled, prefillCountForStability } from "./table";
import { NOUN_FORM_KEYS } from "./types";

function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

describe("prefillCountForStability", () => {
  it("убывает с ростом stability и остаётся в разумных границах", () => {
    const points = [0, 0.5, 1, 3, 7, 15, 30, 120];
    const counts = points.map(prefillCountForStability);
    for (let i = 1; i < counts.length; i++) {
      expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]); // монотонно
    }
    expect(counts[0]).toBe(7); // новому слову — половина таблицы
    expect(counts[counts.length - 1]).toBe(2); // выученному — почти пустая
    for (const c of counts) {
      expect(c).toBeGreaterThanOrEqual(2);
      expect(c).toBeLessThan(NOUN_FORM_KEYS.length);
    }
  });
});

describe("pickPrefilled", () => {
  it("ровно нужное число ячеек, всегда с якорем vns_kas, все ключи валидны", () => {
    for (const stability of [0, 2, 10, 100]) {
      for (let seed = 1; seed <= 5; seed++) {
        const cells = pickPrefilled(stability, lcg(seed));
        expect(cells.size).toBe(prefillCountForStability(stability));
        expect(cells.has("vns_kas")).toBe(true);
        for (const key of cells) expect(NOUN_FORM_KEYS).toContain(key);
      }
    }
  });

  it("детерминирован при одном rng, различен при разных", () => {
    const a = [...pickPrefilled(0, lcg(7))].sort();
    const b = [...pickPrefilled(0, lcg(7))].sort();
    const c = [...pickPrefilled(0, lcg(8))].sort();
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
});
