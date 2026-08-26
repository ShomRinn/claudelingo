import { describe, expect, it } from "vitest";
import { checkRecall, phraseWords } from "./recall";

const PHRASE = "Kavinė yra kairėje nuo rotušės.";

describe("phraseWords", () => {
  it("режет фразу на слова без пунктуации", () => {
    expect(phraseWords(PHRASE)).toEqual(["Kavinė", "yra", "kairėje", "nuo", "rotušės"]);
    expect(phraseWords("  ")).toEqual([]);
  });
});

describe("checkRecall", () => {
  it("точное восстановление (регистр и пунктуация не в счёт)", () => {
    const r = checkRecall("kavinė yra kairėje nuo rotušės", PHRASE);
    expect(r.verdict).toBe("correct");
    expect(r.words).toHaveLength(5);
    expect(r.words.every((w) => w.verdict === "correct")).toBe(true);
  });

  it("одна опечатка в слове — «почти верно» (typo)", () => {
    const r = checkRecall("kavinė yra kaireje nuo rotušės", PHRASE);
    // kaireje = потеря диакритики → diacritic-warning, возьмём настоящую опечатку
    const r2 = checkRecall("kavinė yra kairėja nuo rotušės", PHRASE);
    expect(r.verdict).toBe("diacritic-warning");
    expect(r2.verdict).toBe("typo");
    expect(r2.words[2]).toEqual({ expected: "kairėje", answer: "kairėja", verdict: "typo" });
    expect(r2.words.filter((w) => w.verdict === "correct")).toHaveLength(4);
  });

  it("пропущенное слово: помечено и общий вердикт wrong", () => {
    const r = checkRecall("kavinė kairėje nuo rotušės", PHRASE);
    expect(r.verdict).toBe("wrong");
    expect(r.words).toHaveLength(5);
    expect(r.words[1]).toEqual({ expected: "yra", answer: null, verdict: "wrong" });
    // остальные слова выровнены и засчитаны
    expect(r.words.filter((w) => w.verdict === "correct")).toHaveLength(4);
  });

  it("лишнее слово: помечено и общий вердикт wrong", () => {
    const r = checkRecall("kavinė yra čia kairėje nuo rotušės", PHRASE);
    expect(r.verdict).toBe("wrong");
    expect(r.words).toHaveLength(6);
    expect(r.words[2]).toEqual({ expected: null, answer: "čia", verdict: "wrong" });
  });

  it("совсем не та фраза — wrong", () => {
    expect(checkRecall("aš esu studentas", PHRASE).verdict).toBe("wrong");
    expect(checkRecall("", PHRASE).verdict).toBe("wrong");
  });

  it("правило диакритики использует словарь", () => {
    // "suo" — реальное слово словаря → потеря диакритики в "šuo" считается wrong
    const r = checkRecall("mano suo didelis", "Mano šuo didelis.", {
      dictionary: ["šuo", "suo"],
    });
    expect(r.verdict).toBe("wrong");
  });
});
