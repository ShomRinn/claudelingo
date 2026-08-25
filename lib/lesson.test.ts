import { describe, expect, it } from "vitest";
import { lessonContentSchema } from "./lesson";

const validLesson = {
  grammar: "х".repeat(250),
  vocab: [
    { lt: "namas", ru: "дом", example: "Mano namas — мой дом" },
    { lt: "butas", ru: "квартира", example: "Butas Vilniuje — квартира в Вильнюсе" },
    { lt: "kambarys", ru: "комната", example: "Didelis kambarys — большая комната" },
    { lt: "langas", ru: "окно", example: "Langas į kiemą — окно во двор" },
    { lt: "durys", ru: "дверь", example: "Durys atidarytos — дверь открыта" },
    { lt: "stalas", ru: "стол", example: "Stalas virtuvėje — стол на кухне" },
  ],
  exercises: [
    ...Array.from({ length: 4 }, (_, i) => ({
      type: "choice" as const,
      question: `Вопрос ${i + 1}?`,
      options: ["a", "b", "c", "d"],
      correct: i % 4,
    })),
    { type: "assemble" as const, ru: "Я живу в Вильнюсе", lt: "Aš gyvenu Vilniuje", alternatives: ["Vilniuje aš gyvenu"] },
    { type: "assemble" as const, ru: "Это мой дом", lt: "Tai mano namas", alternatives: [] },
  ],
};

describe("lessonContentSchema", () => {
  it("принимает валидный урок", () => {
    const parsed = lessonContentSchema.parse(validLesson);
    expect(parsed.vocab).toHaveLength(6);
    expect(parsed.exercises).toHaveLength(6);
  });

  it("alternatives по умолчанию — пустой список", () => {
    const noAlt = structuredClone(validLesson);
    // @ts-expect-error намеренно удаляем поле
    delete noAlt.exercises[5].alternatives;
    const parsed = lessonContentSchema.parse(noAlt);
    const last = parsed.exercises[5];
    expect(last.type).toBe("assemble");
    if (last.type === "assemble") expect(last.alternatives).toEqual([]);
  });

  it("отклоняет неверное число упражнений каждого типа", () => {
    const threeChoices = structuredClone(validLesson);
    threeChoices.exercises.splice(0, 1);
    expect(() => lessonContentSchema.parse(threeChoices)).toThrow(/4 упражнения/);

    const oneAssemble = structuredClone(validLesson);
    oneAssemble.exercises.pop();
    expect(() => lessonContentSchema.parse(oneAssemble)).toThrow(/2 упражнения/);
  });

  it("отклоняет мало слов, короткую теорию и кривой choice", () => {
    const fewWords = structuredClone(validLesson);
    fewWords.vocab.splice(0, 2);
    expect(() => lessonContentSchema.parse(fewWords)).toThrow();

    const shortGrammar = structuredClone(validLesson);
    shortGrammar.grammar = "коротко";
    expect(() => lessonContentSchema.parse(shortGrammar)).toThrow();

    const badChoice = structuredClone(validLesson);
    (badChoice.exercises[0] as { correct: number }).correct = 7;
    expect(() => lessonContentSchema.parse(badChoice)).toThrow();

    const threeOptions = structuredClone(validLesson);
    (threeOptions.exercises[1] as { options: string[] }).options = ["a", "b", "c"];
    expect(() => lessonContentSchema.parse(threeOptions)).toThrow();
  });
});
