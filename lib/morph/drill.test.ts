import { describe, expect, it } from "vitest";
import {
  buildDrillSeries,
  checkDrillAnswer,
  DRILL_MIN,
  DRILL_TEMPLATES,
} from "./drill";
import type { FormWord } from "./generate";
import { NOUN_FORM_KEYS, CASES } from "./types";

function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

function noun(id: number, lemma: string): FormWord {
  return {
    id,
    lemma,
    ru: `перевод-${lemma}`,
    pos: "noun",
    morphology: Object.fromEntries(NOUN_FORM_KEYS.map((k) => [k, `${lemma}-${k}`])),
  };
}

const WORDS = [noun(1, "namas"), noun(2, "gatvė"), noun(3, "šalis"), noun(4, "miestas"), noun(5, "kavinė")];
const ADVERB: FormWord = { id: 9, lemma: "čia", ru: "здесь", pos: "adverb", morphology: {} };

describe("DRILL_TEMPLATES", () => {
  it("покрывают 6 падежей и обращаются к валидным ключам", () => {
    const covered = new Set(DRILL_TEMPLATES.map((t) => t.caseKey));
    expect(covered.size).toBeGreaterThanOrEqual(6);
    for (const t of DRILL_TEMPLATES) {
      expect(CASES).toContain(t.caseKey);
      expect(t.lt).toContain("___");
    }
  });
});

describe("buildDrillSeries", () => {
  it("все ожидаемые формы взяты из парадигм, падеж един для серии", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const series = buildDrillSeries(WORDS, 8, lcg(seed))!;
      expect(series).not.toBeNull();
      for (const item of series.items) {
        const word = WORDS.find((w) => w.id === item.wordId)!;
        expect(item.expected).toBe(word.morphology![item.targetKey]);
        expect(item.targetKey.endsWith(`_${series.template.caseKey}`)).toBe(true);
        expect(item.targetKey.startsWith(item.plural ? "dgs" : "vns")).toBe(true);
      }
    }
  });

  it("слова в серии не повторяются, длина ограничена пулом и DRILL_MAX", () => {
    const series = buildDrillSeries(WORDS, 10, lcg(3))!;
    const ids = series.items.map((i) => i.wordId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(series.items.length).toBe(WORDS.length); // просили 10, слов 5
  });

  it("несклоняемые не участвуют; меньше минимума — null", () => {
    expect(buildDrillSeries([ADVERB, ...WORDS.slice(0, 2)], 8, lcg(1))).toBeNull();
    expect(buildDrillSeries([], 8)).toBeNull();
    const okSeries = buildDrillSeries([ADVERB, ...WORDS.slice(0, DRILL_MIN)], 8, lcg(1))!;
    expect(okSeries.items).toHaveLength(DRILL_MIN);
    expect(okSeries.items.every((i) => i.wordId !== ADVERB.id)).toBe(true);
  });
});

describe("checkDrillAnswer", () => {
  const item = {
    wordId: 1,
    lemma: "sūnus",
    ru: "сын",
    targetKey: "dgs_kas",
    plural: true,
    expected: "sūnūs",
    wordForms: ["sūnus", "sūnaus", "sūnūs", "sūnums", "sūnuose"],
  };

  it("верно / опечатка / чужая форма через диакритику — ошибка", () => {
    expect(checkDrillAnswer("sūnūs", item)).toBe("correct");
    expect(checkDrillAnswer("sūnūss", item)).toBe("typo");
    // «sūnus» — другая реальная форма слова: не предупреждение, а ошибка
    expect(checkDrillAnswer("sūnus", item)).toBe("wrong");
    expect(checkDrillAnswer("namas", item)).toBe("wrong");
  });

  it("потеря диакритики без коллизии — предупреждение", () => {
    const noClash = { ...item, expected: "sūnuose", targetKey: "dgs_kur" };
    expect(checkDrillAnswer("sunuose", noClash)).toBe("diacritic-warning");
  });
});
