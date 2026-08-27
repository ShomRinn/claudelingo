import { describe, expect, it } from "vitest";
import {
  buildKnownForms,
  mineCandidates,
  oneTTarget,
  splitSentences,
} from "./mining";

const KNOWN = buildKnownForms([
  { lemma: "namas", morphology: { vns_kas: "namas", vns_kur: "name", dgs_kur: "namuose" } },
  { lemma: "kavinė", morphology: { vns_kas: "kavinė", vns_ka: "kavinę" } },
  { lemma: "lietuvis / lietuvė", morphology: null },
  { lemma: "gyventi", morphology: { es_1sg: "gyvenu", es_3sg: "gyvena" } },
]);

describe("buildKnownForms", () => {
  it("леммы, части пар и формы парадигм — знакомые", () => {
    expect(KNOWN.has("namas")).toBe(true);
    expect(KNOWN.has("namuose")).toBe(true);
    expect(KNOWN.has("lietuve")).toBe(true); // ė нормализована
    expect(KNOWN.has("gyvenu")).toBe(true);
  });
});

describe("oneTTarget: ровно одно новое слово", () => {
  it("одно незнакомое → target", () => {
    expect(oneTTarget("Aš gyvenu name su katinu.", KNOWN)).toBe("katinu");
  });

  it("ноль незнакомых → null; два незнакомых → null", () => {
    expect(oneTTarget("Aš gyvenu namuose.", KNOWN)).toBeNull();
    expect(oneTTarget("Vakar pirkau duoną turguje.", KNOWN)).toBeNull();
  });

  it("служебные и короткие слова знакомы; имя собственное в середине — тоже", () => {
    expect(oneTTarget("Jis gyvena Vilniuje prie kavinės.", KNOWN)).toBe("kavinės");
    // Vilniuje — с большой буквы в середине — не считается новым
  });
});

describe("splitSentences", () => {
  it("режет на предложения 4–12 слов, выбрасывая номера и мусор", () => {
    const text =
      "Aš gyvenu name su broliu. 3. Perskaitykite tekstą. Trumpas. " +
      "Kavinė yra prie namo, o namas yra didelis ir gražus, bet labai senas pastatas stovi ten toli už upės.";
    const out = splitSentences(text);
    expect(out).toContain("Aš gyvenu name su broliu.");
    expect(out.some((s) => /\d/.test(s))).toBe(false); // с цифрами — вон
    expect(out).not.toContain("Trumpas."); // короче 4 слов
    expect(out.every((s) => s.split(" ").length <= 14)).toBe(true);
  });
});

describe("mineCandidates", () => {
  it("возвращает только 1T-кандидаты, без дублей, с лимитом", () => {
    const text =
      "Aš gyvenu name su katinu. Aš gyvenu name su katinu. " +
      "Aš gyvenu namuose dabar gerai. Kavinė yra prie mano ežero.";
    const out = mineCandidates(text, KNOWN);
    expect(out).toEqual([
      { lt: "Aš gyvenu name su katinu.", target: "katinu" },
      { lt: "Kavinė yra prie mano ežero.", target: "ežero" },
    ]);
    expect(mineCandidates(text, KNOWN, 1)).toHaveLength(1);
  });
});
