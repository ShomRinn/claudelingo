import { describe, expect, it } from "vitest";
import { isAnswerAccepted, normalizeAnswer, phraseChips } from "./assemble";

const MAIN = "Aš gyvenu Vilniuje.";
const ALTS = ["Vilniuje aš gyvenu."];

describe("normalizeAnswer", () => {
  it("срезает регистр, лишние пробелы и конечную пунктуацию", () => {
    expect(normalizeAnswer("  AŠ   gyvenu Vilniuje!  ")).toBe("aš gyvenu vilniuje");
    expect(normalizeAnswer("Aš gyvenu Vilniuje…")).toBe("aš gyvenu vilniuje");
  });

  it("сохраняет диакритику", () => {
    expect(normalizeAnswer("Ačiū")).toBe("ačiū");
    expect(normalizeAnswer("Ačiū")).not.toBe(normalizeAnswer("Aciu"));
  });
});

describe("isAnswerAccepted", () => {
  it("точный ответ засчитывается", () => {
    expect(isAnswerAccepted("Aš gyvenu Vilniuje.", MAIN, ALTS)).toBe(true);
  });

  it("другой регистр засчитывается", () => {
    expect(isAnswerAccepted("aš gyvenu vilniuje", MAIN, ALTS)).toBe(true);
  });

  it("лишние пробелы и отсутствие точки засчитываются", () => {
    expect(isAnswerAccepted("  Aš   gyvenu   Vilniuje ", MAIN, ALTS)).toBe(true);
  });

  it("альтернативный порядок слов из списка засчитывается", () => {
    expect(isAnswerAccepted("Vilniuje aš gyvenu", MAIN, ALTS)).toBe(true);
  });

  it("порядок слов не из списка — не засчитывается", () => {
    expect(isAnswerAccepted("Gyvenu aš Vilniuje", MAIN, ALTS)).toBe(false);
  });

  it("альтернатива с запятой в другом месте собирается из чипов main", () => {
    const main = "Aš nesu rusas, aš lietuvis.";
    const alt = "Aš lietuvis, aš nesu rusas.";
    // чипы main дают «Aš lietuvis aš nesu rusas,» — внутренняя пунктуация
    // не должна мешать зачёту альтернативного порядка
    expect(isAnswerAccepted("Aš lietuvis aš nesu rusas,", main, [alt])).toBe(true);
    expect(isAnswerAccepted("aš lietuvis aš nesu rusas", main, [alt])).toBe(true);
  });

  it("потерянная диакритика — не засчитывается", () => {
    expect(isAnswerAccepted("As gyvenu Vilniuje", MAIN, ALTS)).toBe(false);
  });

  it("работает без списка альтернатив", () => {
    expect(isAnswerAccepted("aš gyvenu vilniuje", MAIN)).toBe(true);
    expect(isAnswerAccepted("vilniuje aš gyvenu", MAIN)).toBe(false);
  });
});

describe("phraseChips", () => {
  it("режет фразу на слова без конечной пунктуации", () => {
    expect(phraseChips("Aš gyvenu Vilniuje.")).toEqual(["Aš", "gyvenu", "Vilniuje"]);
    expect(phraseChips("Labai malonu susipažinti!")).toEqual(["Labai", "malonu", "susipažinti"]);
  });

  it("внутренняя пунктуация остаётся при слове", () => {
    expect(phraseChips("Ne, aš esu lietuvis.")).toEqual(["Ne,", "aš", "esu", "lietuvis"]);
  });
});
