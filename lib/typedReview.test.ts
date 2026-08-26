import { describe, expect, it } from "vitest";
import {
  checkLtAnswer,
  checkRuAnswer,
  ruVariants,
  verdictToRating,
} from "./typedReview";

describe("verdictToRating — маппинг результата в оценку", () => {
  it("correct→good, typo→hard, diacritic-warning→hard, wrong→again", () => {
    expect(verdictToRating("correct")).toBe("good");
    expect(verdictToRating("typo")).toBe("hard");
    expect(verdictToRating("diacritic-warning")).toBe("hard");
    expect(verdictToRating("wrong")).toBe("again");
  });
});

describe("ruVariants", () => {
  it("делит по «/» и отбрасывает пояснения в скобках", () => {
    expect(ruVariants("литовец / литовка")).toEqual(["литовец", "литовка"]);
    expect(ruVariants("здравствуйте (вежливое)")).toEqual(["здравствуйте"]);
    expect(ruVariants("страна")).toEqual(["страна"]);
  });
});

describe("checkRuAnswer (lt→ru, мягко)", () => {
  it("любое из значений через «/» засчитывается", () => {
    expect(checkRuAnswer("литовка", "литовец / литовка")).toBe("correct");
    expect(checkRuAnswer("Литовец", "литовец / литовка")).toBe("correct");
  });

  it("ё≈е и дефис≈пробел не считаются ошибкой", () => {
    expect(checkRuAnswer("зеленый", "зелёный")).toBe("correct");
    expect(checkRuAnswer("по литовски", "по-литовски")).toBe("correct");
  });

  it("опечатка в русском — typo, чужое слово — wrong", () => {
    expect(checkRuAnswer("литовкo", "литовец / литовка")).toBe("typo"); // 1 правка
    expect(checkRuAnswer("литовциа", "литовец / литовка")).toBe("typo"); // 2 правки, слово 7 букв
    expect(checkRuAnswer("город", "страна")).toBe("wrong");
  });
});

describe("checkLtAnswer (ru→lt, умная проверка)", () => {
  it("часть леммы-пары засчитывается, диакритика предупреждает", () => {
    expect(checkLtAnswer("lietuvė", "lietuvis / lietuvė")).toBe("correct");
    expect(checkLtAnswer("lietuve", "lietuvis / lietuvė")).toBe("diacritic-warning");
  });

  it("одна опечатка — typo; словарное правило диакритики работает", () => {
    expect(checkLtAnswer("miestsa", "miestas")).toBe("typo");
    expect(
      checkLtAnswer("salis", "šalis", { dictionary: ["šalis", "salis"] }),
    ).toBe("wrong");
  });
});
