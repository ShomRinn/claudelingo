import { describe, expect, it } from "vitest";
import { buildDailySession, weave, type DailyWord } from "./daily";
import { GRADUATION_MODES } from "./session";
import { NOUN_FORM_KEYS } from "./morph/types";
import type { MistakeLike } from "./mistakeRouting";
import { rate, newCard } from "./srs";

function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function word(id: number, state = "review"): DailyWord {
  return {
    id,
    lemma: `zodis${id}`,
    ru: `слово${id}`,
    pos: "noun",
    morphology: Object.fromEntries(NOUN_FORM_KEYS.map((k) => [k, `z${id}-${k}`])),
    audioUrl: `https://cdn/${id}.mp3`,
    example: null,
    state,
    reps: state === "new" ? 0 : 3,
  };
}

const mistake = (id: number): MistakeLike => ({
  id,
  word_id: null,
  kind: "other",
  source: "lesson-choice",
  payload: { question: `q${id}`, options: ["a", "b", "c", "d"], correct: 0 },
});

describe("weave", () => {
  it("база не переупорядочивается, extras распределены между её элементами", () => {
    const base = [1, 2, 3, 4, 5, 6, 7, 8];
    const extras = ["a", "b", "c"];
    const out = weave<number | string>(base, extras, lcg(3));
    expect(out.filter((x) => typeof x === "number")).toEqual(base);
    expect(out).toHaveLength(11);
    // extras не свалены в конец одним куском
    const lastBaseIndex = out.lastIndexOf(8);
    expect(out.slice(0, lastBaseIndex).some((x) => typeof x === "string")).toBe(true);
  });
});

describe("buildDailySession", () => {
  const dueWords = [
    ...Array.from({ length: 10 }, (_, i) => word(i + 1)),
    ...Array.from({ length: 5 }, (_, i) => word(100 + i, "new")),
  ];
  const mistakes = [mistake(1), mistake(2), mistake(3)];

  it("содержит все типы вперемешку и держит размер", () => {
    const items = buildDailySession({
      dueWords,
      mistakes,
      sessionSize: 30,
      rng: lcg(7),
    });
    const kinds = new Set(items.map((i) => i.kind));
    expect(kinds.has("word")).toBe(true);
    expect(kinds.has("mistake")).toBe(true);
    expect(kinds.has("form-choice")).toBe(true);
    expect(kinds.has("ending")).toBe(true);
    // не длинными блоками: ошибки и дриллы не идут подряд в конце
    const nonWordIdx = items
      .map((it, i) => (it.kind === "word" ? -1 : i))
      .filter((i) => i >= 0);
    expect(Math.min(...nonWordIdx)).toBeLessThan(items.length / 2);
    expect(items.length).toBeLessThanOrEqual(30 + 2); // тройки округляются
  });

  it("серия показов нового слова сохраняет порядок режимов (знакомство первым)", () => {
    const items = buildDailySession({
      dueWords,
      mistakes: [],
      sessionSize: 40,
      rng: lcg(5),
    });
    const shows = items.filter((i) => i.kind === "word");
    const byWord = new Map<number, string[]>();
    for (const s of shows) {
      if (s.kind !== "word" || s.show.mode === null) continue;
      const list = byWord.get(s.show.word.id) ?? [];
      list.push(s.show.mode);
      byWord.set(s.show.word.id, list);
    }
    for (const modes of byWord.values()) {
      expect(modes).toEqual([...GRADUATION_MODES]);
    }
    expect(byWord.size).toBeGreaterThan(0);
  });

  it("маленькая сессия: ошибки и дриллы в приоритете, слова добивают остаток", () => {
    const items = buildDailySession({
      dueWords,
      mistakes,
      sessionSize: 12,
      rng: lcg(2),
    });
    expect(items.filter((i) => i.kind === "mistake")).toHaveLength(3);
    expect(items.length).toBeLessThanOrEqual(13);
  });
});

describe("retention меняет интервалы (шаг 53)", () => {
  it("при меньшем удержании интервал длиннее", () => {
    // прогреем карточку до review-состояния
    const now = new Date("2026-01-01T00:00:00Z");
    let card = newCard(now);
    card = rate(card, "good", now);
    card = rate(card, "good", new Date("2026-01-02T00:00:00Z"));
    card = rate(card, "good", new Date("2026-01-05T00:00:00Z"));
    const strict = rate(card, "good", new Date("2026-01-10T00:00:00Z"), 0.95);
    const lax = rate(card, "good", new Date("2026-01-10T00:00:00Z"), 0.8);
    expect(lax.dueAt.getTime()).toBeGreaterThan(strict.dueAt.getTime());
  });
});
