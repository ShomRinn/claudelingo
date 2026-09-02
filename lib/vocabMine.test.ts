import { describe, expect, it } from "vitest";
import { filterMinedWords, minedVocabSchema } from "./vocabMine";

describe("экстракция лексики из теории", () => {
  it("дедуп против словаря и внутри ответа, обрезка до 25", () => {
    const out = filterMinedWords(
      [
        { lt: "Labas rytas", ru: "доброе утро" },
        { lt: "labas rytas ", ru: "дубль по регистру" },
        { lt: "aš", ru: "я" },
        { lt: "labas", ru: "уже в словаре" },
        { lt: "  ", ru: "пусто" },
        ...Array.from({ length: 30 }, (_, i) => ({ lt: `žodis${i}`, ru: `слово${i}` })),
      ],
      ["labas", "vardas"],
    );
    expect(out.some((w) => w.lt === "Labas rytas")).toBe(true);
    expect(out.some((w) => w.lt === "aš")).toBe(true);
    expect(out.some((w) => w.lt.toLowerCase() === "labas")).toBe(false);
    expect(out.filter((w) => w.lt.toLowerCase() === "labas rytas").length).toBe(1);
    expect(out.length).toBeLessThanOrEqual(25);
  });

  it("схема отклоняет мусор", () => {
    expect(() => minedVocabSchema.parse({ words: [{ lt: "", ru: "x" }] })).toThrow();
    expect(minedVocabSchema.parse({ words: [] }).words).toEqual([]);
  });
});
