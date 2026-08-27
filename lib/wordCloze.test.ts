import { describe, expect, it } from "vitest";
import { blankWord, clozeFromLesson, splitExample, type LessonContentStored } from "./wordCloze";
import { checkTyped } from "./answer";

describe("splitExample", () => {
  it("режет пример на литовскую и русскую половины", () => {
    expect(splitExample("Aš gyvenu Vilniuje. — Я живу в Вильнюсе.")).toEqual({
      lt: "Aš gyvenu Vilniuje.",
      ru: "Я живу в Вильнюсе.",
    });
    expect(splitExample("без разделителя")).toBeNull();
  });
});

describe("blankWord", () => {
  it("точная форма закрывается пропуском", () => {
    expect(blankWord("Čia yra kavinė.", "kavinė")).toEqual({
      sentence: "Čia yra ___.",
      answer: "kavinė",
    });
  });

  it("флексия находится по общему префиксу", () => {
    const r = blankWord("Aš einu į kavinę su draugu.", "kavinė");
    expect(r).toEqual({ sentence: "Aš einu į ___ su draugu.", answer: "kavinę" });
  });

  it("пары «a / b» ищутся по первой части; отсутствие слова — null", () => {
    expect(blankWord("Jis yra lietuvis.", "lietuvis / lietuvė")!.answer).toBe("lietuvis");
    expect(blankWord("Čia yra namas.", "kavinė")).toBeNull();
  });

  it("короткие слова не ловят ложных совпадений", () => {
    expect(blankWord("Mes esame čia.", "čia")!.answer).toBe("čia");
    expect(blankWord("Ten stovi telefonas.", "čia")).toBeNull();
  });
});

const CONTENT: LessonContentStored = {
  grammar: "x".repeat(210),
  vocab: [
    { lt: "kavinė", ru: "кафе", example: "Aš einu į kavinę. — Я иду в кафе." },
    { lt: "namas", ru: "дом", example: "Čia yra namas. — Здесь дом." },
    { lt: "duona", ru: "хлеб", example: "пример без разделителя" },
  ],
  exercises: [
    { type: "choice", question: "q", options: ["a", "b", "c", "d"], correct: 0 },
    { type: "assemble", ru: "Я вижу дом.", lt: "Aš matau namą.", alternatives: [] },
  ],
  cloze: [{ lt: "Kavinė yra graži.", ru: "Кафе красивое.", target: "Kavinė" }],
} as unknown as LessonContentStored;

describe("clozeFromLesson", () => {
  it("собирает пропуски из примеров, фраз сборки и LLM-кэша, без дублей", () => {
    const items = clozeFromLesson(CONTENT);
    const sentences = items.map((i) => i.sentence);
    expect(sentences).toContain("Aš einu į ___.");
    expect(sentences.some((s) => s.includes("Aš matau ___"))).toBe(true);
    expect(sentences.some((s) => s.startsWith("___ yra graži"))).toBe(true);
    // битый пример duona просто пропущен
    expect(items.every((i) => i.sentence.includes("___"))).toBe(true);
  });

  it("три исхода умной проверки на cloze-ответе", () => {
    const item = clozeFromLesson(CONTENT).find((i) => i.answer === "kavinę")!;
    expect(checkTyped("kavinę", item.answer)).toBe("correct");
    expect(checkTyped("kavinęe", item.answer)).toBe("typo");
    expect(checkTyped("namas", item.answer)).toBe("wrong");
  });
});
