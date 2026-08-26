import { describe, expect, it } from "vitest";
import { buildTargetedSeries, caseOf, interleaveByCase } from "./targeted";
import type { FormWord } from "./generate";
import { CASES, NOUN_FORM_KEYS } from "./types";

function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const NAMAS: FormWord = {
  id: 1,
  lemma: "namas",
  ru: "дом",
  pos: "noun",
  morphology: {
    vns_kas: "namas", vns_ko: "namo", vns_kam: "namui", vns_ka: "namą",
    vns_kuo: "namu", vns_kur: "name", vns_sauksm: "name",
    dgs_kas: "namai", dgs_ko: "namų", dgs_kam: "namams", dgs_ka: "namus",
    dgs_kuo: "namais", dgs_kur: "namuose", dgs_sauksm: "namai",
  },
};

describe("interleaveByCase", () => {
  it("блоки одного падежа рассыпаются: соседи не делят падеж, пока возможно", () => {
    const blocks = [
      ...Array(4).fill({ c: "ko" }),
      ...Array(4).fill({ c: "ka" }),
      ...Array(4).fill({ c: "kur" }),
    ];
    for (let seed = 1; seed <= 10; seed++) {
      const mixed = interleaveByCase(blocks, (t) => t.c, lcg(seed));
      expect(mixed).toHaveLength(12);
      for (let i = 1; i < mixed.length; i++) {
        expect(mixed[i].c).not.toBe(mixed[i - 1].c);
      }
    }
  });

  it("вырожденный случай (один падеж) не зацикливается", () => {
    const same = Array(3).fill({ c: "ko" });
    expect(interleaveByCase(same, (t) => t.c, lcg(1))).toHaveLength(3);
  });
});

describe("buildTargetedSeries", () => {
  it("покрывает всю парадигму, слабый падеж — чаще, задания валидны", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const series = buildTargetedSeries(NAMAS, ["ko"], lcg(seed));
      // все 14 клеток — среди целей
      const targetKeys = new Set(series.map((t) => t.toKey));
      for (const key of NOUN_FORM_KEYS) expect(targetKeys.has(key)).toBe(true);
      // слабый падеж встречается чаще любого другого
      const byCase = new Map<string, number>();
      for (const t of series) {
        const c = caseOf(t.toKey);
        byCase.set(c, (byCase.get(c) ?? 0) + 1);
      }
      for (const c of CASES) {
        if (c !== "ko") expect(byCase.get("ko")!).toBeGreaterThan(byCase.get(c) ?? 0);
      }
      // формы — ровно из парадигмы
      for (const t of series) {
        expect(t.expected).toBe(NAMAS.morphology![t.toKey]);
        expect(t.given).toBe(NAMAS.morphology![t.fromKey]);
      }
    }
  });

  it("падежи чередуются, а не идут блоками", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const series = buildTargetedSeries(NAMAS, ["ko", "kam"], lcg(seed));
      for (let i = 1; i < series.length; i++) {
        expect(caseOf(series[i].toKey)).not.toBe(caseOf(series[i - 1].toKey));
      }
    }
  });

  it("без полной парадигмы — пусто", () => {
    expect(
      buildTargetedSeries({ id: 2, lemma: "čia", ru: "здесь", pos: "adverb", morphology: {} }, ["ko"]),
    ).toHaveLength(0);
  });
});
