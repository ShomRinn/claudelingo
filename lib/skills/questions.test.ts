import { describe, expect, it } from "vitest";
import {
  QUESTION_WORDS,
  askOptions,
  buildQuestionItems,
  checkForm,
  checkQuestionWord,
  classOf,
  fitsCase,
  formOf,
  formOptions,
  nounOf,
  planQuestionSession,
  questionAudioText,
  questionStages,
  withQuestionRetry,
  wordOptions,
  type Noun,
} from "./questions";
import type { ProgressMap } from "./engine";

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function noun(id: number, lemma: string, ru: string, f: string[], known = true): Noun {
  const keys = ["vns_kas", "vns_ko", "vns_kam", "vns_ka", "vns_kuo", "vns_kur", "vns_sauksm", "dgs_kas", "dgs_ko", "dgs_kam", "dgs_ka", "dgs_kuo", "dgs_kur", "dgs_sauksm"];
  return { id, lemma, ru, known, forms: Object.fromEntries(keys.map((k, i) => [k, f[i]])) };
}

const NAMAS = noun(1, "namas", "дом", ["namas", "namo", "namui", "namą", "namu", "name", "name", "namai", "namų", "namams", "namus", "namais", "namuose", "namai"]);
const BROLIS = noun(2, "brolis", "брат", ["brolis", "brolio", "broliui", "brolį", "broliu", "brolyje", "broli", "broliai", "brolių", "broliams", "brolius", "broliais", "broliuose", "broliai"]);
const MAMA = noun(3, "mama", "мама", ["mama", "mamos", "mamai", "mamą", "mama", "mamoje", "mama", "mamos", "mamų", "mamoms", "mamas", "mamomis", "mamose", "mamos"]);
const GATVE = noun(4, "gatvė", "улица", ["gatvė", "gatvės", "gatvei", "gatvę", "gatve", "gatvėje", "gatve", "gatvės", "gatvių", "gatvėms", "gatves", "gatvėmis", "gatvėse", "gatvės"]);
const TURGUS = noun(5, "turgus", "рынок", ["turgus", "turgaus", "turgui", "turgų", "turgumi", "turguje", "turgau", "turgūs", "turgų", "turgums", "turgus", "turgumis", "turguose", "turgūs"]);
const MUZIEJUS = noun(6, "muziejus", "музей", ["muziejus", "muziejaus", "muziejui", "muziejų", "muziejumi", "muziejuje", "muziejau", "muziejai", "muziejų", "muziejams", "muziejus", "muziejais", "muziejuose", "muziejai"]);
const MOTERIS = noun(7, "moteris", "женщина", ["moteris", "moters", "moteriai", "moterį", "moterimi", "moteryje", "moterie", "moterys", "moterų", "moterims", "moteris", "moterimis", "moteryse", "moterys"]);
const KINO = noun(8, "kino teatras", "кинотеатр", ["kino teatras", "kino teatro", "", "", "", "kino teatre", "", "", "", "", "", "", "", ""]);
const ALL = [NAMAS, BROLIS, MAMA, GATVE, TURGUS, MUZIEJUS, MOTERIS, KINO];

const LEARNED = { answers_total: 5, answers_correct: 5, correct_streak: 5 };

describe("типы слов", () => {
  it("определяются по форме", () => {
    expect(classOf(NAMAS)).toBe("as");
    expect(classOf(BROLIS)).toBe("is");
    expect(classOf(MAMA)).toBe("a");
    expect(classOf(GATVE)).toBe("e");
    expect(classOf(TURGUS)).toBe("us");
    expect(classOf(MUZIEJUS)).toBe("us");
    expect(classOf(MOTERIS)).toBeNull();
    expect(classOf(KINO)).toBeNull();
  });

  it("слово не по правилу в задание не идёт", () => {
    expect(fitsCase(TURGUS, "us", "pkas")).toBe(true);
    expect(fitsCase(MUZIEJUS, "us", "pkas")).toBe(false);
    expect(fitsCase(MUZIEJUS, "us", "kur")).toBe(true);
    // Kuo? у слов на -a совпадает с исходной формой — правило всё равно учится
    expect(fitsCase(MAMA, "a", "kuo")).toBe(true);
    expect(fitsCase(MAMA, "a", "kam")).toBe(true);
  });
});

describe("единицы", () => {
  const items = buildQuestionItems(ALL);

  it("слова-вопросы и окончания по типам", () => {
    const keys = items.map((i) => i.key);
    expect(keys.slice(0, 12)).toEqual(QUESTION_WORDS.filter((w) => w.stage === 0).map((w) => `q:w-${w.code}`));
    expect(keys).toContain("q:ko-as");
    expect(keys).toContain("q:pkur-e");
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    // порядок ввода — по ступеням
    for (let i = 1; i < items.length; i++) expect(items[i].stage).toBeGreaterThanOrEqual(items[i - 1].stage);
  });

  it("незнакомые слова берутся, только если знакомых нет", () => {
    const withStranger = buildQuestionItems([NAMAS, noun(9, "miestas", "город", ["miestas", "miesto", "miestui", "miestą", "miestu", "mieste", "mieste", "miestai", "miestų", "miestams", "miestus", "miestais", "miestuose", "miestai"], false)]);
    const koAs = withStranger.find((i) => i.key === "q:ko-as")!;
    expect(koAs.kind === "ending" && koAs.nouns.map((n) => n.lemma)).toEqual(["namas"]);
    const onlyStranger = buildQuestionItems([{ ...NAMAS, known: false }]);
    const k2 = onlyStranger.find((i) => i.key === "q:ko-as")!;
    expect(k2.kind === "ending" && k2.nouns).toHaveLength(1);
  });

  it("ключи проходят проверку сервера", () => {
    for (const i of items) expect(i.key).toMatch(/^[a-z]{1,16}:[a-z0-9-]{1,32}$/);
  });

  it("без словаря — только слова-вопросы, ступени окончаний пустые и не держат", () => {
    const bare = buildQuestionItems([]);
    expect(bare.every((i) => i.kind === "word")).toBe(true);
    const p: ProgressMap = new Map(bare.filter((i) => i.stage === 0).map((i) => [i.key, LEARNED]));
    // слова kam/ką/kuo ещё не выучены — последняя ступень закрыта
    expect(questionStages(bare, p).map((x) => x.unlocked)).toEqual([true, true, true, false]);
    const all: ProgressMap = new Map(bare.map((i) => [i.key, LEARNED]));
    expect(questionStages(bare, all).map((x) => x.unlocked)).toEqual([true, true, true, true]);
  });
});

describe("занятие", () => {
  const items = buildQuestionItems(ALL);

  it("с нуля — 5 слов-вопросов, сначала знакомство", () => {
    const shows = planQuestionSession(items, new Map(), seeded());
    const keys = [...new Set(shows.map((s) => s.item.key))];
    expect(keys).toEqual(["q:w-kas", "q:w-ko", "q:w-kur", "q:w-kada", "q:w-kodel"]);
    for (const k of keys) expect(shows.find((s) => s.item.key === k)!.mode).toBe("intro");
    expect(shows.every((s) => ["intro", "choice", "typed", "dictation", "meaning"].includes(s.mode))).toBe(true);
  });

  it("окончания: знакомство, выбор, ввод, фраза — диктанта нет", () => {
    const p: ProgressMap = new Map(
      items.filter((i) => i.stage === 0).map((i) => [i.key, LEARNED]),
    );
    const shows = planQuestionSession(items, p, seeded(2));
    const endings = shows.filter((s) => s.item.kind === "ending");
    expect(endings.length).toBeGreaterThan(0);
    expect(endings.every((s) => ["intro", "choice", "typed", "frame", "ask"].includes(s.mode))).toBe(true);
    for (const s of endings) {
      const n = nounOf(s)!;
      expect(s.item.kind === "ending" && s.item.nouns.map((x) => x.id)).toContain(n.id);
    }
    for (let i = 1; i < shows.length; i++) expect(shows[i].item.key).not.toBe(shows[i - 1].item.key);
  });

  it("выученные окончания повторяются фразой и вопросом", () => {
    const p: ProgressMap = new Map(items.map((i) => [i.key, LEARNED]));
    const modes = new Set<string>();
    for (let seed = 1; seed < 30; seed++) {
      for (const s of planQuestionSession(items, p, seeded(seed))) {
        if (s.item.kind === "ending") modes.add(s.mode);
        else expect(["choice", "typed", "dictation", "meaning"]).toContain(s.mode);
      }
    }
    expect([...modes].sort()).toEqual(["ask", "choice", "frame", "typed"]);
  });

  it("озвучка: слово — на знакомстве и диктанте, окончание — только на знакомстве", () => {
    const shows = planQuestionSession(items, new Map(), seeded());
    for (const s of shows) {
      const t = questionAudioText(s);
      if (s.mode === "intro" || s.mode === "dictation") expect(t).toBeTruthy();
      else expect(t).toBeNull();
    }
  });

  it("ошибка — возврат позже, выбор возвращается вводом", () => {
    const shows = planQuestionSession(items, new Map(), seeded());
    const i = shows.findIndex((s) => s.mode === "choice");
    const next = withQuestionRetry(shows, i, shows[i]);
    expect(next.length).toBe(shows.length + (shows.slice(i + 1).some((s) => s.item.key === shows[i].item.key) ? 0 : 1));
  });
});

describe("проверка ответов", () => {
  const forms = Object.values(GATVE.forms);

  it("форма: верно, другая форма, чужое окончание, опечатка в основе", () => {
    expect(checkForm("gatvės", "gatvės", forms)).toBe("correct");
    expect(checkForm(" Gatvėje ", "gatvėje", forms)).toBe("correct");
    expect(checkForm("gatvėje", "gatvės", forms)).toBe("wrong");
    expect(checkForm("gatve", "gatvės", forms)).toBe("wrong");
    expect(checkForm("gatvės", "gatvėje", forms)).toBe("wrong");
    expect(checkForm("gatvėj", "gatvėje", forms)).toBe("wrong");
    expect(checkForm("gatvje", "gatvėje", forms)).toBe("wrong");
    expect(checkForm("gatveje", "gatvėje", forms)).toBe("diacritic-warning");
    expect(checkForm("gtvėje", "gatvėje", forms)).toBe("typo");
    expect(checkForm("", "gatvės", forms)).toBe("wrong");
  });

  it("mamą и mama — разные вопросы, диакритика тут не мелочь", () => {
    const f = Object.values(MAMA.forms);
    expect(checkForm("mama", "mamą", f)).toBe("wrong");
    expect(checkForm("mamos", "mamą", f)).toBe("wrong");
  });

  it("слово-вопрос", () => {
    expect(checkQuestionWord("kodėl", "kodėl")).toBe("correct");
    expect(checkQuestionWord("kodel", "kodėl")).toBe("diacritic-warning");
    expect(checkQuestionWord("kam", "kas")).toBe("wrong");
    expect(checkQuestionWord("ka", "ką")).toBe("diacritic-warning");
    expect(checkQuestionWord("kas", "ką")).toBe("wrong");
    expect(checkQuestionWord("iš kur", "iš kur")).toBe("correct");
  });
});

describe("варианты", () => {
  it("слова: 4 разных, верный среди них", () => {
    for (const w of QUESTION_WORDS) {
      for (const side of ["lt", "ru"] as const) {
        const { options, correct } = wordOptions(w, side, seeded(w.lt.length));
        expect(new Set(options).size).toBe(4);
        expect(options[correct]).toBe(w[side]);
      }
    }
  });

  it("формы: 4 разных, верная среди них", () => {
    for (const n of [NAMAS, BROLIS, MAMA, GATVE, TURGUS]) {
      for (const c of ["ko", "kur", "kam", "ka", "kuo", "pkas", "pko", "pkur"] as const) {
        const { options, correct } = formOptions(n, c, seeded(n.id));
        expect(new Set(options).size).toBe(4);
        expect(options[correct]).toBe(formOf(n, c));
      }
    }
  });

  it("вопрос к форме", () => {
    expect(askOptions("ko")).toEqual({ options: ["Kas?", "Ko?", "Kur?"], correct: 1 });
    expect(askOptions("ka").options[askOptions("ka").correct]).toBe("Ką?");
    expect(askOptions("pkur").options[askOptions("pkur").correct]).toBe("Kur?");
  });
});
