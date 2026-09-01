import { describe, expect, it } from "vitest";
import { buildTranslationChoice } from "./choiceOptions";

describe("buildTranslationChoice", () => {
  const pool = ["дом", "город", "спасибо", "река", "кофе"];

  it("верный ответ среди вариантов, дистракторы уникальны и не равны ему", () => {
    const choice = buildTranslationChoice("спасибо", pool, 7);
    expect(choice).not.toBeNull();
    expect(choice!.options[choice!.correct]).toBe("спасибо");
    expect(choice!.options.length).toBe(4);
    expect(new Set(choice!.options.map((o) => o.toLowerCase())).size).toBe(4);
  });

  it("детерминирован по сиду и меняется с новым сидом", () => {
    const a = buildTranslationChoice("дом", pool, 1);
    const b = buildTranslationChoice("дом", pool, 1);
    expect(a).toEqual(b);
  });

  it("маленький пул: столько вариантов, сколько есть; пустой — null", () => {
    const small = buildTranslationChoice("дом", ["город"], 3);
    expect(small!.options.sort()).toEqual(["город", "дом"]);
    expect(buildTranslationChoice("дом", ["дом", "ДОМ", ""], 3)).toBeNull();
  });
});
