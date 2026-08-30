import { describe, expect, it } from "vitest";
import { coveredGrammarKeys, isFormKeyCovered } from "./covered";

describe("coveredGrammarKeys: какие падежи и времена уже введены", () => {
  it("урок про алфавит не вводит ни падежей, ни времён", () => {
    const text =
      "Литовский алфавит и произношение: гласные, согласные, слог и ударение. " +
      "Дифтонги (ai, au), наречия места и прочее.";
    expect(coveredGrammarKeys(text).size).toBe(0);
  });

  it("литовские и русские названия падежей распознаются", () => {
    const covered = coveredGrammarKeys(
      "Kilmininkas (родительный падеж существительных); vietininkas",
    );
    expect(covered.has("ko")).toBe(true);
    expect(covered.has("kur")).toBe(true);
    expect(covered.has("kuo")).toBe(false);
  });

  it("«наречия места» не считаются местным падежом", () => {
    expect(coveredGrammarKeys("Где что находится: наречия места").has("kur")).toBe(false);
  });

  it("настоящее время открывает глагольные формы es_*", () => {
    const covered = coveredGrammarKeys("Спряжение? Нет: только настоящее время глагола būti");
    expect(covered.has("es")).toBe(true);
    expect(covered.has("but")).toBe(false);
  });
});

describe("isFormKeyCovered", () => {
  const covered = new Set(["ko", "es", "dgs"]);
  it("именительный ед. ч. разрешён всегда — это словарная форма", () => {
    expect(isFormKeyCovered("vns_kas", new Set())).toBe(true);
  });
  it("множественное число закрыто, пока тема не пройдена", () => {
    expect(isFormKeyCovered("dgs_kas", new Set())).toBe(false);
    expect(isFormKeyCovered("dgs_kas", covered)).toBe(true);
    expect(coveredGrammarKeys("Множественное число существительных").has("dgs")).toBe(true);
  });
  it("падеж и время сверяются с пройденным", () => {
    expect(isFormKeyCovered("vns_ko", covered)).toBe(true);
    expect(isFormKeyCovered("dgs_kur", covered)).toBe(false);
    expect(isFormKeyCovered("dgs_ko", covered)).toBe(true);
    expect(isFormKeyCovered("es_1sg", covered)).toBe(true);
    expect(isFormKeyCovered("but_3pl", covered)).toBe(false);
  });
});
