import { describe, expect, it } from "vitest";
import {
  NUMBER_ITEMS,
  NUMBERS_IN_PROGRESS,
  answerText,
  checkDigits,
  checkNumberWords,
  choiceOptions,
  numberToLt,
  pickValue,
  planNumberSession,
  spokenText,
  spreadOut,
  stageSummaries,
  withRetry,
  type NumberShow,
  type ProgressMap,
} from "./numbers";

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const LEARNED = { answers_total: 5, answers_correct: 5, correct_streak: 5 };
const IN_WORK = { answers_total: 2, answers_correct: 1, correct_streak: 1 };

function progressOf(entries: [string, typeof LEARNED][]): ProgressMap {
  return new Map(entries);
}

describe("numberToLt", () => {
  it("числа с листа урока", () => {
    expect(numberToLt(1)).toBe("vienas");
    expect(numberToLt(2, true)).toBe("dvi");
    expect(numberToLt(3, true)).toBe("trys");
    expect(numberToLt(10)).toBe("dešimt");
    expect(numberToLt(12)).toBe("dvylika");
    expect(numberToLt(20)).toBe("dvidešimt");
    expect(numberToLt(100)).toBe("šimtas");
    expect(numberToLt(200)).toBe("du šimtai");
    expect(numberToLt(682)).toBe("šeši šimtai aštuoniasdešimt du");
    expect(numberToLt(110)).toBe("šimtas dešimt");
    expect(numberToLt(215)).toBe("du šimtai penkiolika");
    expect(numberToLt(450)).toBe("keturi šimtai penkiasdešimt");
    expect(numberToLt(1000)).toBe("tūkstantis");
  });

  it("женская форма меняет только последнюю цифру", () => {
    expect(numberToLt(27, true)).toBe("dvidešimt septynios");
    expect(numberToLt(12, true)).toBe("dvylika");
  });

  it("вне диапазона — ошибка", () => {
    expect(() => numberToLt(0)).toThrow();
    expect(() => numberToLt(1001)).toThrow();
  });
});

describe("единицы и ступени", () => {
  it("ключи и id уникальны", () => {
    expect(new Set(NUMBER_ITEMS.map((i) => i.key)).size).toBe(NUMBER_ITEMS.length);
    expect(new Set(NUMBER_ITEMS.map((i) => i.id)).size).toBe(NUMBER_ITEMS.length);
  });

  it("с нуля открыта только первая ступень", () => {
    const s = stageSummaries(new Map());
    expect(s[0].unlocked).toBe(true);
    expect(s.slice(1).every((x) => !x.unlocked)).toBe(true);
  });

  it("следующая ступень открывается при 80% выученного", () => {
    const eight = progressOf([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`num:${n}`, LEARNED]));
    expect(stageSummaries(eight)[1].unlocked).toBe(true);
    const seven = progressOf([1, 2, 3, 4, 5, 6, 7].map((n) => [`num:${n}`, LEARNED]));
    expect(stageSummaries(seven)[1].unlocked).toBe(false);
  });
});

describe("planNumberSession", () => {
  it("первое занятие: новые числа по порядку, не больше лимита, каждое сначала показывается", () => {
    const shows = planNumberSession(new Map(), seeded());
    const ids = [...new Set(shows.map((s) => s.item.key))];
    expect(ids).toEqual(["num:1", "num:2", "num:3", "num:4", "num:5"]);
    for (const key of ids) {
      const first = shows.find((s) => s.item.key === key)!;
      expect(first.mode).toBe("intro");
    }
    expect(new Set(shows.map((s) => s.uid)).size).toBe(shows.length);
  });

  it("новые не входят сверх лимита: в работе уже 5", () => {
    const p = progressOf([1, 2, 3, 4, 5].map((n) => [`num:${n}`, IN_WORK]));
    const shows = planNumberSession(p, seeded());
    expect(shows.some((s) => s.mode === "intro")).toBe(false);
    expect(shows.every((s) => ["num:1", "num:2", "num:3", "num:4", "num:5"].includes(s.item.key))).toBe(true);
  });

  it("выучено 2 из 5 — добавляется ровно 2 новых", () => {
    const p = progressOf([
      ["num:1", LEARNED],
      ["num:2", LEARNED],
      ["num:3", IN_WORK],
      ["num:4", IN_WORK],
      ["num:5", IN_WORK],
    ]);
    const shows = planNumberSession(p, seeded());
    const fresh = [...new Set(shows.filter((s) => s.mode === "intro").map((s) => s.item.key))];
    expect(fresh).toEqual(["num:6", "num:7"]);
  });

  it("закрытая ступень не даёт новых чисел", () => {
    const p = progressOf([1, 2, 3, 4, 5, 6, 7].map((n) => [`num:${n}`, LEARNED]));
    const shows = planNumberSession(p, seeded(3));
    const fresh = new Set(shows.filter((s) => s.mode === "intro").map((s) => s.item.stage));
    expect([...fresh]).toEqual([0]);
  });

  it("всё выученное — занятие из повторения, без знакомств", () => {
    const p = progressOf(NUMBER_ITEMS.map((i) => [i.key, LEARNED]));
    const shows = planNumberSession(p, seeded());
    expect(shows.length).toBeGreaterThan(0);
    expect(shows.some((s) => s.mode === "intro")).toBe(false);
  });

  it("одно и то же число не идёт два раза подряд", () => {
    for (let seed = 1; seed < 40; seed++) {
      const p = progressOf([
        ["num:1", IN_WORK],
        ["num:2", IN_WORK],
      ]);
      const shows = planNumberSession(p, seeded(seed), NUMBERS_IN_PROGRESS);
      for (let i = 1; i < shows.length; i++) {
        expect(shows[i].item.key).not.toBe(shows[i - 1].item.key);
      }
    }
  });
});

describe("задания", () => {
  it("диапазон даёт некруглое число внутри", () => {
    const item = NUMBER_ITEMS.find((i) => i.key === "num:r21-29")!;
    for (let seed = 1; seed < 50; seed++) {
      const v = pickValue(item, seeded(seed));
      expect(v).toBeGreaterThanOrEqual(21);
      expect(v).toBeLessThanOrEqual(29);
    }
    const big = NUMBER_ITEMS.find((i) => i.key === "num:r601-699")!;
    const v = pickValue(big, seeded(7));
    expect(v % 10).not.toBe(0);
    expect(answerText(big, v).startsWith("šeši šimtai")).toBe(true);
  });

  it("ответ цифрами", () => {
    expect(checkDigits(" 682 ", 682)).toBe(true);
    expect(checkDigits("1 000", 1000)).toBe(true);
    expect(checkDigits("682a", 682)).toBe(false);
    expect(checkDigits("", 1)).toBe(false);
    expect(checkDigits("68", 682)).toBe(false);
  });

  it("женская форма звучит вместе со словом", () => {
    const item = NUMBER_ITEMS.find((i) => i.key === "num:f7")!;
    expect(answerText(item, 7)).toBe("septynios");
    expect(spokenText(item, 7)).toBe("septynios draugės");
  });

  it("варианты выбора: 4 разных, верный среди них", () => {
    for (const item of NUMBER_ITEMS) {
      const rng = seeded(item.id);
      const value = pickValue(item, rng);
      const { options, correct } = choiceOptions(item, value, rng);
      expect(new Set(options).size).toBe(options.length);
      expect(options.length).toBe(4);
      expect(options[correct]).toBe(answerText(item, value));
    }
  });

  it("у женской формы среди вариантов есть обычная форма того же числа", () => {
    const item = NUMBER_ITEMS.find((i) => i.key === "num:f4")!;
    const { options } = choiceOptions(item, 4, seeded());
    expect(options).toContain("keturi");
    expect(options).toContain("keturios");
  });
});

describe("checkNumberWords", () => {
  it("верно, опечатка, другое число", () => {
    expect(checkNumberWords("septynios", "septynios")).toBe("correct");
    expect(checkNumberWords("  Du   šimtai ", "du šimtai")).toBe("correct");
    expect(checkNumberWords("septyni", "septynios")).toBe("wrong");
    expect(checkNumberWords("trisdešimt", "trylika")).toBe("wrong");
    expect(checkNumberWords("sesi", "šeši")).toBe("diacritic-warning");
    expect(checkNumberWords("devyniolka", "devyniolika")).toBe("typo");
    expect(checkNumberWords("", "du")).toBe("wrong");
  });
});

describe("withRetry", () => {
  const item = (key: string) => NUMBER_ITEMS.find((i) => i.key === key)!;
  const show = (uid: number, key: string): NumberShow => ({ uid, item: item(key), mode: "typed", value: item(key).value });

  it("ошибка — число возвращается через 3 задания", () => {
    const q = [show(1, "num:1"), show(2, "num:2"), show(3, "num:3"), show(4, "num:4"), show(5, "num:5")];
    const next = withRetry(q, 0, q[0]);
    expect(next.map((s) => s.item.key)).toEqual(["num:1", "num:2", "num:3", "num:4", "num:1", "num:5"]);
    expect(next[4].uid).toBe(6);
  });

  it("в конце занятия перед повтором встают другие числа", () => {
    const q = [show(1, "num:1"), show(2, "num:3"), show(3, "num:1"), show(4, "num:2")];
    const next = withRetry(q, 3, q[3]);
    expect(next.slice(4).map((s) => s.item.key)).toEqual(["num:1", "num:3", "num:2"]);
    expect(new Set(next.map((s) => s.uid)).size).toBe(next.length);
  });

  it("других чисел нет — повтор просто в хвост", () => {
    const q = [show(1, "num:2")];
    expect(withRetry(q, 0, q[0]).map((s) => s.item.key)).toEqual(["num:2", "num:2"]);
  });

  it("повтор уже впереди — второй не добавляется", () => {
    const q = [show(1, "num:1"), show(2, "num:2"), show(3, "num:1")];
    expect(withRetry(q, 0, q[0])).toBe(q);
  });

  it("не ставится вплотную к тому же числу", () => {
    const q = [show(1, "num:1"), show(2, "num:2"), show(3, "num:3"), show(4, "num:2"), show(5, "num:4"), show(6, "num:5")];
    const next = withRetry(q, 1, q[1]);
    // num:2 уже впереди (uid 4) — не добавляем
    expect(next).toBe(q);
    const q2 = [show(1, "num:1"), show(2, "num:2"), show(3, "num:3"), show(4, "num:4"), show(5, "num:3")];
    const n2 = withRetry(q2, 0, { ...q2[0], item: item("num:3"), value: 3 });
    const keys = n2.map((s) => s.item.key);
    for (let i = 1; i < keys.length; i++) {
      if (i !== 1) expect(keys[i] === "num:3" && keys[i - 1] === "num:3").toBe(false);
    }
  });

  it("выбор после ошибки возвращается вводом, знакомство — выбором", () => {
    const q = [{ ...show(1, "num:1"), mode: "choice" as const }, show(2, "num:2"), show(3, "num:3"), show(4, "num:4")];
    expect(withRetry(q, 0, q[0]).at(-1)!.mode).toBe("typed");
    const q3 = [{ ...show(1, "num:1"), mode: "intro" as const }, show(2, "num:2"), show(3, "num:3"), show(4, "num:4")];
    expect(withRetry(q3, 0, q3[0]).at(-1)!.mode).toBe("choice");
  });
});

describe("занятие без повторов подряд", () => {
  it("1000 случайных состояний прогресса", () => {
    const rng = seeded(42);
    const states = [
      { answers_total: 3, answers_correct: 3, correct_streak: 3 },
      { answers_total: 4, answers_correct: 2, correct_streak: 0 },
      LEARNED,
    ];
    for (let run = 0; run < 1000; run++) {
      const p: ProgressMap = new Map();
      const upto = Math.floor(rng() * NUMBER_ITEMS.length);
      for (const item of NUMBER_ITEMS.slice(0, upto)) {
        const r = rng();
        p.set(item.key, r < 0.7 ? LEARNED : states[Math.floor(rng() * 2)]);
      }
      const shows = planNumberSession(p, rng);
      const counts = new Map<string, number>();
      for (const s of shows) counts.set(s.item.key, (counts.get(s.item.key) ?? 0) + 1);
      const learnedCount = [...p.values()].filter((c) => c === LEARNED).length;
      const avoidable = [...counts.values()].every((c) => c <= Math.ceil(shows.length / 2));
      // выученных хватает на прослойки — развести можно всегда
      if (learnedCount >= 3) expect(avoidable, `run ${run}`).toBe(true);
      if (!avoidable) continue;
      for (let i = 1; i < shows.length; i++) {
        expect(shows[i].item.key, `run ${run} pos ${i}`).not.toBe(shows[i - 1].item.key);
      }
      // знакомство — первый показ нового числа
      for (const s of shows.filter((x) => x.mode === "intro")) {
        expect(shows.find((x) => x.item.key === s.item.key)).toBe(s);
      }
      expect(new Set(shows.map((s) => s.uid)).size).toBe(shows.length);
    }
  });

  it("spreadOut разводит пару в конце", () => {
    const item = (key: string) => NUMBER_ITEMS.find((i) => i.key === key)!;
    const mk = (uid: number, key: string): NumberShow => ({ uid, item: item(key), mode: "typed", value: 1 });
    const out = spreadOut([mk(1, "num:1"), mk(2, "num:2"), mk(3, "num:3"), mk(4, "num:3")]);
    const keys = out.map((s) => s.item.key);
    for (let i = 1; i < keys.length; i++) expect(keys[i]).not.toBe(keys[i - 1]);
  });
});

it("одно новое число и мало остального — добираем повторением", () => {
  const p = progressOf(NUMBER_ITEMS.filter((i) => i.key !== "num:1000").map((i) => [i.key, LEARNED]));
  const shows = planNumberSession(p, seeded(5));
  expect(shows.filter((s) => s.item.key === "num:1000")).toHaveLength(4);
  expect(shows.length).toBeGreaterThanOrEqual(7);
  for (let i = 1; i < shows.length; i++) expect(shows[i].item.key).not.toBe(shows[i - 1].item.key);
});

it("одно число в работе — занятие добирается повторением до 10 заданий", () => {
  const p = progressOf([
    ...NUMBER_ITEMS.slice(0, 10).map((i): [string, typeof LEARNED] => [i.key, LEARNED]),
    ["num:f1", IN_WORK],
  ]);
  // ступень женских форм открыта, но лимит 1 — новых не берём
  const shows = planNumberSession(p, seeded(3), 1);
  expect(shows.length).toBeGreaterThanOrEqual(10);
  expect(shows.filter((s) => s.item.key === "num:f1")).toHaveLength(2);
});
