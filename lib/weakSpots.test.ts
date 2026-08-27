import { describe, expect, it } from "vitest";
import { isLeech, LEECH_LAPSES, selectWeakWords, type WeakWordInput } from "./weakSpots";

const word = (id: number, over: Partial<WeakWordInput> = {}): WeakWordInput => ({
  id,
  lemma: `w${id}`,
  ru: `п${id}`,
  state: "review",
  stability: 10,
  difficulty: 5,
  lapses: 0,
  ...over,
});

describe("isLeech", () => {
  it(`lapses ≥ ${LEECH_LAPSES} — пиявка`, () => {
    expect(isLeech({ lapses: 5 })).toBe(true);
    expect(isLeech({ lapses: 7 })).toBe(true);
    expect(isLeech({ lapses: 4 })).toBe(false);
    expect(isLeech({ lapses: null })).toBe(false);
  });
});

describe("selectWeakWords", () => {
  it("недавняя ошибка поднимает слово выше стабильного; пиявка помечена и в топе", () => {
    const words = [
      word(1, { stability: 90, difficulty: 1 }), // выученное — слабости почти нет
      word(2, { stability: 2, difficulty: 8 }), // трудное и нестабильное
      word(3, { stability: 60, difficulty: 2 }), // среднее, но с недавней ошибкой
      word(4, { lapses: 6, stability: 5, difficulty: 7 }), // пиявка
    ];
    const out = selectWeakWords(words, new Set([3]), 10);
    expect(out[0].id).toBe(3); // ошибка — главный сигнал
    const leech = out.find((w) => w.id === 4)!;
    expect(leech.leech).toBe(true);
    expect(out.indexOf(leech)).toBeLessThan(out.findIndex((w) => w.id === 2));
    expect(out.find((w) => w.id === 1)!.score).toBeLessThan(out.find((w) => w.id === 2)!.score);
  });

  it("новые слова без ошибок не попадают; с ошибкой — попадают; лимит режет", () => {
    const words = [
      word(1, { state: "new" }),
      word(2, { state: "new" }),
      word(3),
      word(4),
      word(5),
    ];
    const out = selectWeakWords(words, new Set([2]), 3);
    expect(out.map((w) => w.id)).toContain(2);
    expect(out.map((w) => w.id)).not.toContain(1);
    expect(out).toHaveLength(3);
  });
});
