import { describe, expect, it } from "vitest";
import { checkEnding, commonStem, endingInput } from "./ending";
import type { FormWord } from "./generate";

/** Полные наборы форм: 5 склонений существительных + примеры прочего. */
const PARADIGMS: Record<string, { forms: string[]; stem: string }> = {
  // 1-е скл. (-as)
  namas: {
    forms: ["namas", "namo", "namui", "namą", "namu", "name", "namai", "namų", "namams", "namus", "namais", "namuose"],
    stem: "nam",
  },
  // 1-е скл. (-ias): kelias / kelio / kelyje…
  kelias: {
    forms: ["kelias", "kelio", "keliui", "kelią", "keliu", "kelyje", "keliai", "kelių", "keliams", "kelius", "keliais", "keliuose"],
    stem: "kel",
  },
  // 2-е скл. (-a)
  duona: {
    forms: ["duona", "duonos", "duonai", "duoną", "duona", "duonoje", "duonos", "duonų", "duonoms", "duonas", "duonomis", "duonose"],
    stem: "duon",
  },
  // 2-е скл. (-ė)
  gatvė: {
    forms: ["gatvė", "gatvės", "gatvei", "gatvę", "gatve", "gatvėje", "gatvės", "gatvių", "gatvėms", "gatves", "gatvėmis", "gatvėse"],
    stem: "gatv",
  },
  // 3-е скл. (-is, ж.р.): в vietininkas основа šaly-
  šalis: {
    forms: ["šalis", "šalies", "šaliai", "šalį", "šalimi", "šalyje", "šalys", "šalių", "šalims", "šalis", "šalimis", "šalyse"],
    stem: "šal",
  },
  // 4-е скл. (-us): sūnus/sūnūs — ū только в основе, окончания us/ūs
  sūnus: {
    forms: ["sūnus", "sūnaus", "sūnui", "sūnų", "sūnumi", "sūnuje", "sūnūs", "sūnų", "sūnums", "sūnus", "sūnumis", "sūnuose"],
    stem: "sūn",
  },
  // 5-е скл. (-uo): наращение -en-
  vanduo: {
    forms: ["vanduo", "vandens", "vandeniui", "vandenį", "vandeniu", "vandenyje", "vandenys", "vandenų", "vandenims", "vandenis", "vandenimis", "vandenyse"],
    stem: "vand",
  },
  akmuo: {
    forms: ["akmuo", "akmens", "akmeniui", "akmenį", "akmeniu", "akmenyje", "akmenys", "akmenų", "akmenims", "akmenis", "akmenimis", "akmenyse"],
    stem: "akm",
  },
  // прилагательное (-us): jaukus/jaukaus/jaukiam…
  jaukus: {
    forms: ["jaukus", "jaukaus", "jaukiam", "jaukų", "jaukiu", "jaukiame", "jaukūs", "jaukių", "jaukiems", "jaukius", "jaukiais", "jaukiuose"],
    stem: "jauk",
  },
  // глагол dirbti: основы dirb-
  dirbti: {
    forms: ["dirbu", "dirbi", "dirba", "dirbame", "dirbate", "dirbo", "dirbau", "dirbai", "dirbome", "dirbote", "dirbs", "dirbsime"],
    stem: "dirb",
  },
};

describe("commonStem: 10 слов разных склонений", () => {
  for (const [lemma, { forms, stem }] of Object.entries(PARADIGMS)) {
    it(`${lemma} → «${stem}»`, () => {
      expect(commonStem(forms)).toBe(stem);
    });
  }

  it("край: пусто и расходящиеся с первой буквы", () => {
    expect(commonStem([])).toBe("");
    expect(commonStem(["einu", "ėjau"])).toBe("");
  });
});

describe("checkEnding", () => {
  const sunusEndings = ["us", "aus", "ui", "ų", "umi", "uje", "ūs", "ums", "umis", "uose"];

  it("точное совпадение — correct, пустое — wrong", () => {
    expect(checkEnding("uose", "uose", sunusEndings)).toBe("correct");
    expect(checkEnding("  ", "us", sunusEndings)).toBe("wrong");
  });

  it("ū и u различаются, когда меняют форму: us вместо ūs — ошибка", () => {
    // sūnus (vns_kas) и sūnūs (dgs_kas): «us» — другое реальное окончание
    expect(checkEnding("us", "ūs", sunusEndings)).toBe("wrong");
    expect(checkEnding("ūs", "us", sunusEndings)).toBe("wrong");
  });

  it("потеря диакритики без смены формы — предупреждение", () => {
    const gatveEndings = ["ė", "ės", "ei", "ę", "e", "ėje", "ių", "ėms", "es", "ėmis", "ėse"];
    expect(checkEnding("ese", "ėse", gatveEndings)).toBe("diacritic-warning");
  });

  it("порог опечаток 0: одна лишняя буква — wrong", () => {
    expect(checkEnding("uosee", "uose", sunusEndings)).toBe("wrong");
    expect(checkEnding("uos", "uose", sunusEndings)).toBe("wrong");
  });

  it("регистр и пробелы не мешают", () => {
    expect(checkEnding(" Uose ", "uose", sunusEndings)).toBe("correct");
  });
});

describe("endingInput", () => {
  const full: FormWord = {
    id: 5,
    lemma: "namas",
    ru: "дом",
    pos: "noun",
    morphology: {
      vns_kas: "namas", vns_ko: "namo", vns_kam: "namui", vns_ka: "namą",
      vns_kuo: "namu", vns_kur: "name", vns_sauksm: "name",
      dgs_kas: "namai", dgs_ko: "namų", dgs_kam: "namams", dgs_ka: "namus",
      dgs_kuo: "namais", dgs_kur: "namuose", dgs_sauksm: "namai",
    },
  };

  it("режет форму на основу и окончание, несёт рамку и окончания парадигмы", () => {
    const ex = endingInput(full, "dgs_kur")!;
    expect(ex.stem).toBe("nam");
    expect(ex.ending).toBe("uose");
    expect(ex.question).toContain("Viskas vyksta ___");
    expect(ex.paradigmEndings).toContain("as");
    expect(ex.paradigmEndings).toContain("uose");
  });

  it("слишком короткая основа или пустое окончание — null", () => {
    const alternating: FormWord = {
      ...full,
      morphology: { ...full.morphology!, vns_kas: "ųnamas" },
    };
    expect(endingInput(alternating, "vns_kas")).toBeNull();
    expect(endingInput({ ...full, morphology: null }, "vns_kas")).toBeNull();
  });
});
