import { describe, expect, it } from "vitest";
import {
  buildDictationPool,
  checkDictation,
  extractAssemblePhrases,
  stripPunctuation,
  type DictationItem,
} from "./dictation";

const word = (lt: string, ru = "перевод", wordId = 1): DictationItem => ({
  kind: "word",
  wordId,
  lt,
  ru,
  audioUrl: null,
});

describe("extractAssemblePhrases", () => {
  it("берёт только assemble с валидными строками", () => {
    const content = {
      exercises: [
        { type: "choice", question: "?", options: ["a"], correct: 0 },
        { type: "assemble", lt: "Aš gyvenu Vilniuje.", ru: "Я живу в Вильнюсе." },
        { type: "assemble", lt: "  ", ru: "пусто" },
        { type: "assemble", lt: 42, ru: "битое" },
      ],
    };
    expect(extractAssemblePhrases(content)).toEqual([
      { lt: "Aš gyvenu Vilniuje.", ru: "Я живу в Вильнюсе." },
    ]);
  });

  it("не падает на мусоре", () => {
    expect(extractAssemblePhrases(null)).toEqual([]);
    expect(extractAssemblePhrases({})).toEqual([]);
    expect(extractAssemblePhrases({ exercises: "oops" })).toEqual([]);
  });
});

describe("buildDictationPool", () => {
  const words = [
    { wordId: 1, lt: "čia", ru: "здесь", audioUrl: "u1" },
    { wordId: 2, lt: "ten", ru: "там", audioUrl: null },
  ];
  const phrases = [
    { lt: "Kur yra kavinė?", ru: "Где кафе?" },
    { lt: "Aš esu namie.", ru: "Я дома." },
  ];

  it("смешивает слова и фразы, без дублей, детерминированно с фиксированным rng", () => {
    const pool = buildDictationPool(words, phrases, 12, () => 0);
    expect(pool).toHaveLength(4);
    expect(pool.filter((i) => i.kind === "word")).toHaveLength(2);
    expect(pool.filter((i) => i.kind === "phrase")).toHaveLength(2);
    // rng=0 — детерминированная перестановка: тот же вызов даёт тот же порядок
    expect(buildDictationPool(words, phrases, 12, () => 0)).toEqual(pool);
  });

  it("дубли (без учёта регистра) и пустые тексты отбрасываются", () => {
    const pool = buildDictationPool(
      [...words, { wordId: 3, lt: "Čia", ru: "дубль", audioUrl: null }, { wordId: 4, lt: " ", ru: "x", audioUrl: null }],
      [...phrases, { lt: "kur yra kavinė?", ru: "дубль" }],
      12,
      () => 0,
    );
    expect(pool).toHaveLength(4);
  });

  it("режет по limit", () => {
    expect(buildDictationPool(words, phrases, 3, () => 0)).toHaveLength(3);
    expect(buildDictationPool(words, phrases, 0, () => 0)).toHaveLength(0);
  });
});

describe("stripPunctuation", () => {
  it("убирает знаки, не трогая буквы с диакритикой", () => {
    expect(stripPunctuation("Kur yra kavinė?").trim()).toBe("Kur yra kavinė");
    expect(stripPunctuation("«Ačiū», — sakė.").replace(/\s+/gu, " ").trim()).toBe("Ačiū sakė");
  });
});

describe("checkDictation", () => {
  it("слово: верно / опечатка / диакритика", () => {
    expect(checkDictation("dešinėje", word("dešinėje"))).toBe("correct");
    expect(checkDictation("dešinėja", word("dešinėje"))).toBe("typo");
    expect(checkDictation("desineje", word("dešinėje"))).toBe("diacritic-warning");
    expect(checkDictation("kairėje", word("dešinėje"))).toBe("wrong");
  });

  it("слово: правило «диакритика меняет слово» использует словарь", () => {
    // šuo/suo — если "suo" тоже слово словаря, потеря диакритики = wrong
    expect(checkDictation("suo", word("šuo"), { dictionary: ["šuo", "suo"] })).toBe("wrong");
    expect(checkDictation("suo", word("šuo"), { dictionary: ["šuo"] })).toBe("diacritic-warning");
  });

  it("слово-пара: любая из частей засчитывается", () => {
    expect(checkDictation("lietuvė", word("lietuvis / lietuvė"))).toBe("correct");
  });

  it("фраза: регистр и пунктуация не оцениваются", () => {
    const phrase: DictationItem = { kind: "phrase", lt: "Kur yra kavinė?", ru: "Где кафе?" };
    expect(checkDictation("kur yra kavinė", phrase)).toBe("correct");
    expect(checkDictation("Kur yra kavine", phrase)).toBe("diacritic-warning");
    expect(checkDictation("kur yra kavinę", phrase)).toBe("diacritic-warning");
    expect(checkDictation("kur tu kavinė", phrase)).toBe("wrong");
  });
});
