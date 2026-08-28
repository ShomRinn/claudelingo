import { describe, expect, it } from "vitest";
import { dedupeCards, groupByTopic, importedCardsSchema, topicOf } from "./cards";

describe("importedCardsSchema", () => {
  it("валидный ответ модели проходит", () => {
    const parsed = importedCardsSchema.parse({
      topic: "Еда",
      cards: [
        { lt: "duona", ru: "хлеб", example: "Šviežia duona. — Свежий хлеб." },
        { lt: "pienas", ru: "молоко" },
      ],
    });
    expect(parsed.cards).toHaveLength(2);
  });

  it("пустые строки и отсутствие карточек — брак", () => {
    expect(() =>
      importedCardsSchema.parse({ topic: "Еда", cards: [{ lt: "", ru: "хлеб" }] }),
    ).toThrow();
    expect(() => importedCardsSchema.parse({ topic: "Еда", cards: [] })).toThrow();
    expect(() =>
      importedCardsSchema.parse({ topic: "х", cards: [{ lt: "duona", ru: "хлеб" }] }),
    ).toThrow();
  });
});

describe("dedupeCards", () => {
  it("повторы по литовской стороне схлопываются без учёта регистра", () => {
    const out = dedupeCards([
      { lt: "duona", ru: "хлеб" },
      { lt: "Duona ", ru: "хлеб (повтор)" },
      { lt: "pienas", ru: "молоко" },
    ]);
    expect(out.map((c) => c.lt)).toEqual(["duona", "pienas"]);
  });
});

describe("topicOf / groupByTopic", () => {
  it("своя тема важнее главы; без всего — «Без темы»", () => {
    expect(topicOf({ topic: "Еда", chapterTitle: "Глава 1" })).toBe("Еда");
    expect(topicOf({ topic: null, chapterTitle: "Глава 1" })).toBe("Глава 1");
    expect(topicOf({ topic: "  ", chapterTitle: null })).toBe("Без темы");
  });

  it("группировка сохраняет порядок появления тем", () => {
    const groups = groupByTopic([
      { topic: null, chapterTitle: "Алфавит", lemma: "a" },
      { topic: "Еда", chapterTitle: null, lemma: "duona" },
      { topic: null, chapterTitle: "Алфавит", lemma: "b" },
    ]);
    expect([...groups.keys()]).toEqual(["Алфавит", "Еда"]);
    expect(groups.get("Алфавит")).toHaveLength(2);
  });
});
