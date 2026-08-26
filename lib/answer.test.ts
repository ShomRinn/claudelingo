import { describe, expect, it } from "vitest";
import {
  checkTyped,
  damerauLevenshtein,
  diffLetters,
  stripDiacritics,
  typoThreshold,
} from "./answer";

describe("damerauLevenshtein", () => {
  it("каждый тип опечатки стоит одну правку", () => {
    expect(damerauLevenshtein("namas", "namas")).toBe(0);
    expect(damerauLevenshtein("nama", "namas")).toBe(1); // пропуск буквы
    expect(damerauLevenshtein("namaas", "namas")).toBe(1); // лишняя буква
    expect(damerauLevenshtein("namos", "namas")).toBe(1); // замена
    expect(damerauLevenshtein("nmaas", "namas")).toBe(1); // перестановка соседних
  });

  it("перестановка — одна правка, а не две", () => {
    expect(damerauLevenshtein("ab", "ba")).toBe(1);
    expect(damerauLevenshtein("gyvenu", "gyvneu")).toBe(1);
  });

  it("несколько правок суммируются", () => {
    expect(damerauLevenshtein("kavine", "kavos")).toBe(3);
  });
});

describe("stripDiacritics", () => {
  it("снимает литовскую диакритику в обе стороны регистра", () => {
    expect(stripDiacritics("ąčęėįšųūž")).toBe("aceeisuuz");
    expect(stripDiacritics("Ačiū")).toBe("Aciu");
  });
});

describe("typoThreshold — пороги по длине", () => {
  it("1–2 буквы → 0; 3–5 → 1; 6+ → 2", () => {
    expect(typoThreshold(1)).toBe(0);
    expect(typoThreshold(2)).toBe(0);
    expect(typoThreshold(3)).toBe(1);
    expect(typoThreshold(5)).toBe(1);
    expect(typoThreshold(6)).toBe(2);
    expect(typoThreshold(12)).toBe(2);
  });
});

describe("checkTyped", () => {
  it("точный ответ, регистр и пробелы — correct", () => {
    expect(checkTyped("namas", "namas")).toBe("correct");
    expect(checkTyped("  NAMAS ", "namas")).toBe("correct");
    expect(checkTyped("Aš gyvenu  Vilniuje", "aš gyvenu vilniuje")).toBe("correct");
  });

  it("пустой ввод — wrong", () => {
    expect(checkTyped("", "namas")).toBe("wrong");
    expect(checkTyped("   ", "namas")).toBe("wrong");
  });

  it("опечатки в пределах порога — typo (вставка/удаление/замена/перестановка)", () => {
    expect(checkTyped("gyvenuu", "gyvenu")).toBe("typo"); // вставка
    expect(checkTyped("gyvnu", "gyvenu")).toBe("typo"); // удаление
    expect(checkTyped("gyvena", "gyvenu")).toBe("typo"); // замена
    expect(checkTyped("gyvneu", "gyvenu")).toBe("typo"); // перестановка
  });

  it("короткое слово: диакритика — предупреждение, а не опечатка", () => {
    expect(checkTyped("is", "iš")).toBe("diacritic-warning");
  });

  it("порог 0 для 1–2 букв: любая правка — wrong", () => {
    expect(checkTyped("tu", "aš")).toBe("wrong");
    expect(checkTyped("t", "tu")).toBe("wrong");
  });

  it("порог 1 для 3–5: одна правка typo, две — wrong", () => {
    expect(checkTyped("nama", "namas")).toBe("typo");
    expect(checkTyped("nama s", "namas")).toBe("typo"); // пробел внутри = вставка
    expect(checkTyped("nam", "namas")).toBe("wrong");
  });

  it("порог 2 для 6+: две правки typo, три — wrong", () => {
    expect(checkTyped("gyvn", "gyvenu")).toBe("typo"); // 2 правки
    expect(checkTyped("gyv", "gyvenu")).toBe("wrong"); // 3 правки
  });

  it("диакритика: пропущена — предупреждение, если слово не меняется", () => {
    expect(checkTyped("aciu", "ačiū")).toBe("diacritic-warning");
    expect(checkTyped("zmogus", "žmogus")).toBe("diacritic-warning");
  });

  it("диакритика в обратную сторону (лишняя) — тоже предупреждение", () => {
    expect(checkTyped("namąs", "namas")).toBe("diacritic-warning");
  });

  it("ą≠a, когда без диакритики получается другое слово словаря", () => {
    const dictionary = ["šalis", "salis"];
    expect(checkTyped("salis", "šalis", { dictionary })).toBe("wrong");
    // без такого слова в словаре — предупреждение
    expect(checkTyped("salis", "šalis", { dictionary: ["šalis"] })).toBe(
      "diacritic-warning",
    );
  });

  it("опечатка поверх диакритики считается по расстоянию", () => {
    // 'aciu' — чистая диакритика (warning); 'atiū' — уже настоящая правка
    expect(checkTyped("atiū", "ačiū")).toBe("typo");
    // а 2 правки на 4-буквенном слове порог уже не прощает
    expect(checkTyped("acia", "ačiū")).toBe("wrong");
  });
});

describe("diffLetters — подсветка отличий", () => {
  it("замена буквы", () => {
    expect(diffLetters("namos", "namas")).toEqual([
      { type: "same", char: "n" },
      { type: "same", char: "a" },
      { type: "same", char: "m" },
      { type: "sub", answer: "o", expected: "a" },
      { type: "same", char: "s" },
    ]);
  });

  it("пропущенная и лишняя буквы", () => {
    expect(diffLetters("nama", "namas")).toEqual([
      { type: "same", char: "n" },
      { type: "same", char: "a" },
      { type: "same", char: "m" },
      { type: "same", char: "a" },
      { type: "missing", expected: "s" },
    ]);
    expect(diffLetters("namass", "namas")).toContainEqual({ type: "extra", answer: "s" });
  });

  it("диакритика подсвечивается как замена", () => {
    const ops = diffLetters("aciu", "ačiū");
    expect(ops).toContainEqual({ type: "sub", answer: "c", expected: "č" });
    expect(ops).toContainEqual({ type: "sub", answer: "u", expected: "ū" });
  });
});
