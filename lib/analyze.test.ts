import { describe, expect, it } from "vitest";
import {
  analyzeOutSchema,
  extractJson,
  mergeChapters,
  type DbChapter,
} from "./analyze";

const existing: DbChapter[] = [
  {
    id: 1,
    title: "Приветствие и знакомство",
    grammar: ["личные местоимения", "būti"],
    vocab_theme: "знакомство",
    source_refs: [{ bookId: 1, note: "урок 1" }],
    status: "done",
    position: 1,
  },
  {
    id: 2,
    title: "Профессии",
    grammar: ["vardininkas"],
    vocab_theme: "работа",
    source_refs: null,
    status: "new",
    position: 2,
  },
];

describe("analyzeOutSchema", () => {
  it("принимает валидный ответ и подставляет дефолты", () => {
    const parsed = analyzeOutSchema.parse({
      chapters: [{ id: null, title: "Числа" }],
    });
    expect(parsed.chapters[0]).toMatchObject({
      grammar: [],
      vocab_theme: null,
      source_note: null,
    });
  });

  it("отклоняет пустой список и мусорные id", () => {
    expect(() => analyzeOutSchema.parse({ chapters: [] })).toThrow();
    expect(() =>
      analyzeOutSchema.parse({ chapters: [{ id: -5, title: "X" }] }),
    ).toThrow();
  });
});

describe("mergeChapters", () => {
  it("встраивает новую тему между существующими", () => {
    const merged = mergeChapters(
      existing,
      [
        { id: 1, title: "…", grammar: [], vocab_theme: null, source_note: null },
        { id: null, title: "Числительные", grammar: ["skaičiai"], vocab_theme: "числа", source_note: "урок 2" },
        { id: 2, title: "…", grammar: [], vocab_theme: null, source_note: null },
      ],
      2,
    );
    expect(merged.map((c) => c.id)).toEqual([1, null, 2]);
    expect(merged.map((c) => c.position)).toEqual([1, 2, 3]);
    expect(merged[1].source_refs).toEqual([{ bookId: 2, note: "урок 2" }]);
    expect(merged[1].status).toBe("new");
  });

  it("пересечение получает source_refs второй книги, статус и грамматика сохраняются", () => {
    const merged = mergeChapters(
      existing,
      [
        { id: 1, title: "Знакомство (переименовано моделью)", grammar: ["asmeniniai įvardžiai"], vocab_theme: null, source_note: "skyrius 1" },
        { id: 2, title: "…", grammar: [], vocab_theme: null, source_note: null },
      ],
      2,
    );
    expect(merged[0].source_refs).toEqual([
      { bookId: 1, note: "урок 1" },
      { bookId: 2, note: "skyrius 1" },
    ]);
    expect(merged[0].status).toBe("done");
    expect(merged[0].title).toBe("Приветствие и знакомство");
    expect(merged[0].grammar).toContain("būti");
    expect(merged[0].grammar).toContain("asmeniniai įvardžiai");
  });

  it("не дублирует source_ref той же книги", () => {
    const merged = mergeChapters(
      existing,
      [
        { id: 1, title: "…", grammar: [], vocab_theme: null, source_note: "урок 1–2" },
        { id: 2, title: "…", grammar: [], vocab_theme: null, source_note: null },
      ],
      1,
    );
    expect(merged[0].source_refs).toEqual([{ bookId: 1, note: "урок 1" }]);
  });

  it("бросает ошибку при потере главы", () => {
    expect(() =>
      mergeChapters(
        existing,
        [{ id: 1, title: "…", grammar: [], vocab_theme: null, source_note: null }],
        1,
      ),
    ).toThrow(/Потеряны существующие главы/);
  });

  it("бросает ошибку на несуществующий и повторный id", () => {
    expect(() =>
      mergeChapters(
        existing,
        [
          { id: 1, title: "…", grammar: [], vocab_theme: null, source_note: null },
          { id: 2, title: "…", grammar: [], vocab_theme: null, source_note: null },
          { id: 99, title: "…", grammar: [], vocab_theme: null, source_note: null },
        ],
        1,
      ),
    ).toThrow(/id=99/);
    expect(() =>
      mergeChapters(
        existing,
        [
          { id: 1, title: "…", grammar: [], vocab_theme: null, source_note: null },
          { id: 1, title: "…", grammar: [], vocab_theme: null, source_note: null },
          { id: 2, title: "…", grammar: [], vocab_theme: null, source_note: null },
        ],
        1,
      ),
    ).toThrow(/дважды/);
  });
});

describe("extractJson", () => {
  it("вытаскивает JSON из markdown-заборов и преамбулы", () => {
    const text = 'Вот программа:\n```json\n{"chapters": [{"id": null, "title": "Тест"}]}\n```';
    expect(extractJson(text)).toEqual({
      chapters: [{ id: null, title: "Тест" }],
    });
  });

  it("бросает ошибку, если JSON нет", () => {
    expect(() => extractJson("никакого джсона")).toThrow();
  });
});
