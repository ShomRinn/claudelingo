import { describe, expect, it } from "vitest";
import { formChoice, pickFormExercises, usableKeys, type FormWord } from "./generate";
import { NOUN_FORM_KEYS, VERB_FORM_KEYS } from "./types";

const NAMAS: FormWord = {
  id: 1,
  lemma: "namas",
  ru: "дом",
  pos: "noun",
  morphology: {
    vns_kas: "namas",
    vns_ko: "namo",
    vns_kam: "namui",
    vns_ka: "namą",
    vns_kuo: "namu",
    vns_kur: "name",
    vns_sauksm: "name",
    dgs_kas: "namai",
    dgs_ko: "namų",
    dgs_kam: "namams",
    dgs_ka: "namus",
    dgs_kuo: "namais",
    dgs_kur: "namuose",
    dgs_sauksm: "namai",
  },
};

const EITI: FormWord = {
  id: 2,
  lemma: "eiti",
  ru: "идти",
  pos: "verb",
  morphology: Object.fromEntries(VERB_FORM_KEYS.map((k, i) => [k, `forma${i}`])),
};

const ADVERB: FormWord = { id: 3, lemma: "čia", ru: "здесь", pos: "adverb", morphology: {} };

describe("usableKeys", () => {
  it("существительное — 14 ключей, глагол — 18, наречие — ноль", () => {
    expect(usableKeys(NAMAS)).toHaveLength(14);
    expect(usableKeys(EITI)).toHaveLength(18);
    expect(usableKeys(ADVERB)).toHaveLength(0);
    expect(usableKeys({ ...NAMAS, morphology: null })).toHaveLength(0);
  });
});

describe("formChoice", () => {
  it("правильный ответ среди вариантов и стоит на индексе correct", () => {
    for (const key of NOUN_FORM_KEYS) {
      const ex = formChoice(NAMAS, key, () => 0.42);
      expect(ex).not.toBeNull();
      expect(ex!.options).toHaveLength(4);
      expect(ex!.options[ex!.correct]).toBe(NAMAS.morphology![key]);
    }
  });

  it("дистракторы не совпадают ни между собой, ни с правильным", () => {
    for (let seed = 0; seed < 20; seed++) {
      const rng = () => ((seed * 9301 + 49297) % 233280) / 233280;
      const ex = formChoice(NAMAS, "vns_kur", rng)!;
      expect(new Set(ex.options).size).toBe(4);
    }
  });

  it("вопрос существительного несёт рамку падежа и лемму, глагола — местоимение и время", () => {
    const noun = formChoice(NAMAS, "vns_ko", () => 0.1)!;
    expect(noun.question).toContain("Čia nėra ___");
    expect(noun.question).toContain("namas");
    expect(noun.question).toContain("kilmininkas");
    const verb = formChoice(EITI, "but_2pl", () => 0.1)!;
    expect(verb.question).toContain("Jūs vakar ___");
    expect(verb.question).toContain("eiti");
  });

  it("нет ключа или мало различных форм — null", () => {
    expect(formChoice(ADVERB, "vns_kas")).toBeNull();
    const poor: FormWord = {
      ...NAMAS,
      morphology: { vns_kas: "a", vns_ko: "a", vns_kam: "a", vns_ka: "b" },
    };
    expect(formChoice(poor, "vns_kas")).toBeNull();
  });
});

/** Детерминированный LCG — у константного rng выбор пар вырождается. */
function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

describe("pickFormExercises", () => {
  it("набирает count упражнений без повторов пар (слово, клетка)", () => {
    const list = pickFormExercises([NAMAS, EITI], 10, lcg(7));
    expect(list).toHaveLength(10);
    const pairs = list.map((e) => `${e.wordId}:${e.targetKey}`);
    expect(new Set(pairs).size).toBe(10);
  });

  it("слов меньше, чем нужно — отдаёт сколько есть; без слов — пусто", () => {
    // у одного существительного максимум 14 разных клеток
    expect(pickFormExercises([NAMAS], 99, lcg(11)).length).toBeLessThanOrEqual(14);
    expect(pickFormExercises([ADVERB], 10)).toHaveLength(0);
    expect(pickFormExercises([], 10)).toHaveLength(0);
  });
});
