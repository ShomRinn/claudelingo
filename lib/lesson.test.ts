import { describe, expect, it, vi } from "vitest";
import {
  exercisesOnlySchema,
  filterNewLemmas,
  lessonContentSchema,
  runLessonPipeline,
  validatorResponseSchema,
  type LessonContent,
} from "./lesson";

const validLesson = {
  // новый формат: теория по разделам с мини-проверками (почти у каждого)
  theory: Array.from({ length: 6 }, (_, i) => ({
    text: `### Он или она? Часть ${i + 1}\n\n${"объяснение простыми словами ".repeat(4)}`,
    checks:
      i === 0
        ? []
        : i % 2 === 0
          ? [
              {
                type: "choice" as const,
                question: `Что мы только что разобрали (${i + 1})?`,
                options: ["первое", "второе", "третье"],
                correct: 1,
                explain: "Потому что именно об этом был раздел.",
              },
            ]
          : [
              {
                type: "match" as const,
                instruction: "Соедини русское с литовским",
                pairs: [
                  { left: "я", right: "aš" },
                  { left: "ты", right: "tu" },
                  { left: "мы", right: "mes" },
                ],
              },
            ],
  })),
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

describe("runLessonPipeline", () => {
  const lessonA = { grammar: "A" } as unknown as LessonContent;
  const lessonB = { grammar: "B" } as unknown as LessonContent;
  const lessonC = { grammar: "C" } as unknown as LessonContent;

  it("валидный с первого раза: одна генерация, одна проверка", async () => {
    const generate = vi.fn().mockResolvedValue(lessonA);
    const validate = vi.fn().mockResolvedValue({ ok: true, errors: [] });
    const res = await runLessonPipeline({ generate, validate });
    expect(res).toEqual({ lesson: lessonA, validated: true, regenerations: 0 });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith();
    expect(validate).toHaveBeenCalledTimes(1);
  });

  it("ошибка → регенерация с перечнем → ок", async () => {
    const generate = vi.fn().mockResolvedValueOnce(lessonA).mockResolvedValueOnce(lessonB);
    const validate = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, errors: ["ne teisingai → neteisingai"] })
      .mockResolvedValueOnce({ ok: true, errors: [] });
    const res = await runLessonPipeline({ generate, validate });
    expect(res).toEqual({ lesson: lessonB, validated: true, regenerations: 1 });
    expect(generate).toHaveBeenNthCalledWith(2, ["ne teisingai → neteisingai"]);
    expect(validate).toHaveBeenLastCalledWith(lessonB);
  });

  it("ошибки не ушли за 2 цикла: validated=false, 3 генерации, 3 проверки", async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(lessonA)
      .mockResolvedValueOnce(lessonB)
      .mockResolvedValueOnce(lessonC);
    const validate = vi.fn().mockResolvedValue({ ok: false, errors: ["klaida"] });
    const res = await runLessonPipeline({ generate, validate });
    expect(res).toEqual({ lesson: lessonC, validated: false, regenerations: 2 });
    expect(generate).toHaveBeenCalledTimes(3);
    expect(validate).toHaveBeenCalledTimes(3);
  });

  it("валидатор упал: урок отдаётся с validated=false, без регенераций", async () => {
    const generate = vi.fn().mockResolvedValue(lessonA);
    const validate = vi.fn().mockRejectedValue(new Error("haiku недоступен"));
    const res = await runLessonPipeline({ generate, validate });
    expect(res).toEqual({ lesson: lessonA, validated: false, regenerations: 0 });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("ошибка генерации при регенерации пробрасывается наружу", async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(lessonA)
      .mockRejectedValueOnce(new Error("модель упала"));
    const validate = vi.fn().mockResolvedValue({ ok: false, errors: ["klaida"] });
    await expect(runLessonPipeline({ generate, validate })).rejects.toThrow("модель упала");
  });
});

describe("validatorResponseSchema", () => {
  it("принимает ok и ошибки, подставляет дефолт errors", () => {
    expect(validatorResponseSchema.parse({ ok: true })).toEqual({ ok: true, errors: [] });
    expect(validatorResponseSchema.parse({ ok: false, errors: ["x"] })).toEqual({
      ok: false,
      errors: ["x"],
    });
  });

  it("отклоняет мусор", () => {
    expect(() => validatorResponseSchema.parse({ ok: "да" })).toThrow();
    expect(() => validatorResponseSchema.parse({ errors: [] })).toThrow();
  });
});

describe("filterNewLemmas — дедуп без учёта регистра", () => {
  const vocab = [
    { lt: "miestas", ru: "город" },
    { lt: "Gatvė", ru: "улица" },
    { lt: "namas", ru: "дом" },
  ];

  it("дубль-лемма в другом регистре не проходит", () => {
    const result = filterNewLemmas(vocab, ["MIESTAS", "gatvė"]);
    expect(result.map((v) => v.lt)).toEqual(["namas"]);
  });

  it("дубли внутри самого урока схлопываются", () => {
    const result = filterNewLemmas(
      [{ lt: "namas" }, { lt: "Namas" }, { lt: "butas" }],
      [],
    );
    expect(result.map((v) => v.lt)).toEqual(["namas", "butas"]);
  });

  it("пустой словарь пропускает всё", () => {
    expect(filterNewLemmas(vocab, [])).toHaveLength(3);
  });
});

describe("exercisesOnlySchema", () => {
  it("принимает набор 4+2 и отклоняет неверные пропорции", () => {
    const parsed = exercisesOnlySchema.parse({ exercises: validLesson.exercises });
    expect(parsed.exercises).toHaveLength(6);

    const fiveChoices = {
      exercises: [
        ...validLesson.exercises.filter((e) => e.type === "choice"),
        validLesson.exercises[0],
        validLesson.exercises[4],
      ],
    };
    expect(() => exercisesOnlySchema.parse(fiveChoices)).toThrow(/4 упражнения/);
  });
});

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

    const shortTheory = structuredClone(validLesson);
    shortTheory.theory = shortTheory.theory.slice(0, 3);
    expect(() => lessonContentSchema.parse(shortTheory)).toThrow();

    const fewChecks = structuredClone(validLesson);
    fewChecks.theory = fewChecks.theory.map((s) => ({ ...s, checks: [] }));
    expect(() => lessonContentSchema.parse(fewChecks)).toThrow(/check/);

    // choice-проверка без внятного explain — брак
    const noExplain = structuredClone(validLesson) as unknown as {
      theory: { checks: { type: string; explain?: string }[] }[];
    };
    for (const s of noExplain.theory) {
      for (const c of s.checks) if (c.type === "choice") c.explain = "коротко";
    }
    expect(() => lessonContentSchema.parse(noExplain)).toThrow();

    const badChoice = structuredClone(validLesson);
    (badChoice.exercises[0] as { correct: number }).correct = 7;
    expect(() => lessonContentSchema.parse(badChoice)).toThrow();

    const threeOptions = structuredClone(validLesson);
    (threeOptions.exercises[1] as { options: string[] }).options = ["a", "b", "c"];
    expect(() => lessonContentSchema.parse(threeOptions)).toThrow();
  });
});
