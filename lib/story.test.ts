import { describe, expect, it } from "vitest";
import { knownRatio, storyContentSchema } from "./story";

const WORDS: { lemma: string; morphology: Record<string, string> | null }[] = [
  { lemma: "namas", morphology: { vns_kas: "namas", vns_kur: "name", dgs_kur: "namuose" } },
  { lemma: "kavinė", morphology: { vns_kas: "kavinė", vns_kur: "kavinėje" } },
  { lemma: "gyventi", morphology: { es_1sg: "gyvenu", es_3sg: "gyvena" } },
];

describe("knownRatio: доля изученных слов", () => {
  it("текст из словаря — доля высокая; чужой — низкая", () => {
    const known = "Aš gyvenu name. Kavinėje yra namas.";
    const alien = "Vėžlys plaukia vandenyne su delfinu ir banginiu.";
    expect(knownRatio(known, WORDS)).toBeGreaterThan(0.8);
    expect(knownRatio(alien, WORDS)).toBeLessThan(0.5);
  });

  it("служебные слова и имена собственные в середине — знакомые", () => {
    const text = "Jis gyvena Vilniuje ir dabar yra name.";
    expect(knownRatio(text, WORDS)).toBe(1);
  });
});

describe("storyContentSchema", () => {
  const paragraph = (words: number) => ({
    lt: Array(words).fill("žodis").join(" ") + ".",
    ru: "перевод абзаца",
  });
  const questions = [
    { question: "Кто герой?", options: ["a", "b", "c", "d"], correct: 0 },
    { question: "Где он живёт?", options: ["a", "b", "c", "d"], correct: 1 },
  ];

  it("50–140 слов проходят, меньше и больше — нет", () => {
    expect(
      storyContentSchema.parse({ title: "История", paragraphs: [paragraph(40), paragraph(40)], questions }),
    ).toBeTruthy();
    expect(() =>
      storyContentSchema.parse({ title: "История", paragraphs: [paragraph(20), paragraph(20)], questions }),
    ).toThrow("50–140");
    expect(() =>
      storyContentSchema.parse({ title: "История", paragraphs: [paragraph(80), paragraph(80)], questions }),
    ).toThrow("50–140");
  });

  it("регресс: 58 слов (реальный ответ модели) — валидная история, деньги не теряются", () => {
    expect(
      storyContentSchema.parse({ title: "История", paragraphs: [paragraph(29), paragraph(29)], questions }),
    ).toBeTruthy();
    // и ровно на границах
    expect(
      storyContentSchema.parse({ title: "История", paragraphs: [paragraph(25), paragraph(25)], questions }),
    ).toBeTruthy();
    expect(
      storyContentSchema.parse({ title: "История", paragraphs: [paragraph(70), paragraph(70)], questions }),
    ).toBeTruthy();
  });
});
