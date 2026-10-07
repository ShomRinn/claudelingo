import { describe, expect, it } from "vitest";
import {
  DAYS,
  OFTEN,
  acceptedPhrases,
  buildTimeItems,
  checkTimeAnswer,
  checkTimeDigits,
  clockHourOf,
  clockText,
  genitiveHour,
  minutesOf,
  ordinalHour,
  phraseOf,
  planTimeSession,
  styleOf,
  timeAudioText,
  timeOptions,
  timePhrase,
  timeStages,
  to12,
  withTimeRetry,
  wordTimeOptions,
  type TimeShow,
} from "./time";
import type { ProgressMap } from "./engine";

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const LEARNED = { answers_total: 5, answers_correct: 5, correct_streak: 5 };
const ITEMS = buildTimeItems();
const ALL_LEARNED: ProgressMap = new Map(ITEMS.map((i) => [i.key, LEARNED]));

/** Все показы, которые тренажёр реально выдаёт. */
function everyShow(progress: ProgressMap = ALL_LEARNED, rounds = 60): TimeShow[] {
  const out: TimeShow[] = [];
  for (let seed = 1; seed <= rounds; seed++) out.push(...planTimeSession(ITEMS, progress, seeded(seed)));
  return out;
}

describe("время словами", () => {
  it("ровные часы и «во сколько»", () => {
    expect(timePhrase(3, 0, "exact")).toBe("trečia valanda");
    expect(timePhrase(12, 0, "exact")).toBe("dvylikta valanda");
    expect(timePhrase(1, 0, "when")).toBe("pirmą valandą");
    expect(timePhrase(2, 0, "when")).toBe("antrą valandą");
  });

  it("час дня — pirma/pirmos/pirmą, а не viena/vienos", () => {
    expect(timePhrase(1, 0, "exact")).toBe("pirma valanda");
    expect(timePhrase(1, 0, "when")).toBe("pirmą valandą");
    expect(checkTimeAnswer("pusė vienos", ["pusė pirmos"])).toBe("wrong");
    expect(checkTimeAnswer("penkios po vienos", ["penkios po pirmos"])).toBe("wrong");
  });

  it("половина — следующий час, и «в полтретьего»", () => {
    expect(timePhrase(6, 30, "half")).toBe("pusė šešių");
    expect(timePhrase(3, 30, "half")).toBe("pusė trijų");
    expect(timePhrase(1, 30, "half")).toBe("pusė pirmos");
    expect(timePhrase(1, 30, "whenHalf")).toBe("pusę pirmos");
    expect(timePhrase(3, 30, "whenHalf")).toBe("pusę trijų");
  });

  it("минуты после часа, полная и короткая форма", () => {
    expect(timePhrase(5, 15, "past")).toBe("penkiolika po penkių");
    expect(timePhrase(10, 25, "past")).toBe("dvidešimt penkios po dešimties");
    expect(timePhrase(1, 5, "past")).toBe("penkios po pirmos");
    expect(acceptedPhraseList(1, 5, "past")).toContain("penkios minutės po pirmos");
    expect(acceptedPhraseList(6, 10, "past")).toContain("dešimt minučių po šešių");
  });

  it("без скольких: час дня — pirma, а не viena", () => {
    expect(timePhrase(11, 45, "to")).toBe("be penkiolikos dvylika");
    expect(timePhrase(5, 40, "to")).toBe("be dvidešimties šešios");
    expect(timePhrase(12, 55, "to")).toBe("be penkių pirma");
    expect(timePhrase(1, 35, "to")).toBe("be dvidešimt penkių dvi");
  });

  it("официально и как на табло — часы женского рода", () => {
    expect(timePhrase(17, 0, "official")).toBe("septyniolikta valanda");
    expect(timePhrase(24, 0, "official")).toBe("dvidešimt ketvirta valanda");
    expect(timePhrase(21, 0, "official")).toBe("dvidešimt pirma valanda");
    expect(timePhrase(17, 20, "digital")).toBe("septyniolika dvidešimt");
    expect(timePhrase(14, 30, "digital")).toBe("keturiolika trisdešimt");
    // valanda — женский род: dvidešimt viena, dvidešimt dvi, dvidešimt keturios
    expect(timePhrase(21, 30, "digital")).toBe("dvidešimt viena trisdešimt");
    expect(timePhrase(22, 10, "digital")).toBe("dvidešimt dvi dešimt");
    expect(timePhrase(13, 45, "digital")).toBe("trylika keturiasdešimt penkios");
  });

  it("часы на циферблате", () => {
    expect([to12(13), to12(12), to12(24), to12(0)]).toEqual([1, 12, 12, 12]);
    expect(ordinalHour(17)).toBe("septyniolikta");
    expect(genitiveHour(13)).toBe("pirmos");
    expect(clockText(9, 5)).toBe("9:05");
  });
});

function acceptedPhraseList(h: number, m: number, style: "past"): string[] {
  const show = {
    uid: 1,
    item: ITEMS.find((i) => i.key === `t:h-${h}`)!,
    mode: "typed",
    value: m,
  } as TimeShow;
  expect(styleOf(show)).toBe(style);
  return acceptedPhrases(show);
}

describe("проверка ответа", () => {
  const half = ["pusė šešių"];
  it("верно и опечатка", () => {
    expect(checkTimeAnswer("pusė šešių", half)).toBe("correct");
    expect(checkTimeAnswer("  Pusė  šešių ", half)).toBe("correct");
    expect(checkTimeAnswer("be penkiolikos dvylka", ["be penkiolikos dvylika"])).toBe("typo");
    expect(checkTimeAnswer("", half)).toBe("wrong");
  });

  it("без литовских букв — засчитывается с предупреждением", () => {
    expect(checkTimeAnswer("puse sesiu", half)).toBe("diacritic-warning");
    expect(checkTimeAnswer("trecia valanda", ["trečia valanda"])).toBe("diacritic-warning");
    expect(checkTimeAnswer("treciq valandq", ["trečia valanda"])).toBe("wrong");
    expect(checkTimeAnswer("be dvidesimties sesios", ["be dvidešimties šešios"])).toBe(
      "diacritic-warning",
    );
  });

  it("другое время и не та форма — ошибка", () => {
    expect(checkTimeAnswer("pusė septynių", half)).toBe("wrong");
    expect(checkTimeAnswer("trečia valanda", ["ketvirta valanda"])).toBe("wrong");
    // кардинал вместо порядкового — это и есть то, что учится
    expect(checkTimeAnswer("dvylika valanda", ["dvylikta valanda"])).toBe("wrong");
    expect(checkTimeAnswer("dvi valanda", ["antra valanda"])).toBe("wrong");
    // а вот это различается только диакритикой — с обычной клавиатуры
    // ученик иначе и не напишет, поэтому засчитываем с предупреждением
    expect(checkTimeAnswer("trečią valandą", ["trečia valanda"])).toBe("diacritic-warning");
    expect(checkTimeAnswer("pusė šešių", ["pusę šešių"])).toBe("diacritic-warning");
    expect(checkTimeAnswer("dvidešimt vienas trisdešimt", ["dvidešimt viena trisdešimt"])).toBe(
      "wrong",
    );
  });

  it("не та форма числа — ошибка, а не опечатка", () => {
    expect(checkTimeAnswer("pusė penki", ["pusė penkių"])).toBe("wrong");
    expect(checkTimeAnswer("septyniolikta dvidešimt", ["septyniolika dvidešimt"])).toBe("wrong");
    expect(checkTimeAnswer("be penkiolika dvylika", ["be penkiolikos dvylika"])).toBe("wrong");
    expect(checkTimeAnswer("trečia valandų", ["trečia valanda"])).toBe("wrong");
  });

  it("полная форма с minutės и minučių засчитывается", () => {
    expect(checkTimeAnswer("be penkiolikos minučių dvylika", ["be penkiolikos dvylika", "be penkiolikos minučių dvylika"])).toBe("correct");
    const accepted = acceptedPhraseList(5, 15, "past");
    expect(checkTimeAnswer("penkiolika minučių po penkių", accepted)).toBe("correct");
    expect(checkTimeAnswer("penkiolika po penkių", accepted)).toBe("correct");
  });

  it("цифрами: час 13–24 сверяется точно", () => {
    expect(checkTimeDigits("17:20", 17, 20)).toBe(true);
    expect(checkTimeDigits("17.20", 17, 20)).toBe(true);
    expect(checkTimeDigits("17", 17, 0)).toBe(true);
    expect(checkTimeDigits("17:00", 17, 0)).toBe(true);
    expect(checkTimeDigits("5:20", 17, 20)).toBe(false);
    expect(checkTimeDigits("17:2", 17, 20)).toBe(false);
    expect(checkTimeDigits("17:70", 17, 20)).toBe(false);
    expect(checkTimeDigits("abc", 17, 0)).toBe(false);
  });
});

describe("единицы и занятие", () => {
  it("дни, слова и часы", () => {
    expect(ITEMS).toHaveLength(DAYS.length + OFTEN.length + 12 + 5 + 12);
    expect(new Set(ITEMS.map((i) => i.key)).size).toBe(ITEMS.length);
    for (const i of ITEMS) expect(i.key).toMatch(/^[a-z]{1,16}:[a-z0-9-]{1,32}$/);
    expect(timeStages(ITEMS, new Map()).map((s) => s.total)).toEqual([8, 14, 12, 5, 12]);
  });

  it("с нуля — дни недели, сначала знакомство", () => {
    const shows = planTimeSession(ITEMS, new Map(), seeded());
    const keys = [...new Set(shows.map((s) => s.item.key))];
    expect(keys).toEqual(["t:d-pirm", "t:d-antr", "t:d-trec", "t:d-ketv", "t:d-penk"]);
    for (const k of keys) expect(shows.find((s) => s.item.key === k)!.mode).toBe("intro");
  });

  it("каждое задание собрано целиком и в своей форме", () => {
    for (const s of everyShow()) {
      const phrase = phraseOf(s);
      const accepted = acceptedPhrases(s);
      if (s.item.kind === "day" || s.item.kind === "often") continue;
      expect(phrase, s.item.key).not.toMatch(/undefined|NaN/);
      expect(accepted[0]).toBe(phrase);
      const h = clockHourOf(s);
      const m = minutesOf(s);
      expect(h, s.item.key).toBeGreaterThanOrEqual(1);
      expect(m).toBeGreaterThanOrEqual(0);
      expect(m).toBeLessThan(60);
      if (s.item.kind === "hour") {
        const style = styleOf(s);
        const form =
          style === "exact"
            ? ordinalHour(s.item.hour)
            : style === "when"
              ? `${s.item.hour}`
              : genitiveHour(s.item.hour);
        if (style !== "when") expect(phrase, `${s.item.key} ${style}`).toContain(form);
        // «pusė šešių» показывает 5:30
        if (style === "half" || style === "whenHalf") expect(to12(h + 1)).toBe(s.item.hour);
        else expect(h).toBe(s.item.hour);
      }
      if (s.item.kind === "mingen") {
        expect(60 - m).toBe(s.item.minutes);
        expect(phrase.startsWith("be ")).toBe(true);
      }
      if (s.item.kind === "official") {
        expect(h).toBe(s.item.hour);
        expect(h).toBeGreaterThanOrEqual(13);
        // 24:30 не существует — только ровная граница суток
        if (h === 24) expect(m).toBe(0);
        // порядковая форма — главное: на табло читаем только в диктанте
        if (s.mode !== "dictation") expect(m).toBe(0);
      }
    }
  });

  it("у часов есть стрелки и «во сколько», у официального времени — диктант", () => {
    const hourModes = new Set<string>();
    const officialModes = new Set<string>();
    // ступени слов и часов выучены — тогда в занятие входят новые единицы
    // ступеней «без скольких» и «официально»
    const partly: ProgressMap = new Map(
      ITEMS.filter((i) => i.stage <= 1).map((i) => [i.key, LEARNED]),
    );
    const upToOfficial: ProgressMap = new Map(
      ITEMS.filter((i) => i.stage <= 3).map((i) => [i.key, LEARNED]),
    );
    for (const s of [...everyShow(), ...everyShow(partly, 20), ...everyShow(upToOfficial, 20)]) {
      if (s.item.kind === "hour") hourModes.add(s.mode);
      if (s.item.kind === "official") officialModes.add(s.mode);
    }
    expect([...hourModes].sort()).toEqual(["choice", "clock", "intro", "typed", "when"]);
    expect([...officialModes].sort()).toEqual(["choice", "dictation", "intro", "typed"]);
  });

  it("одно и то же не идёт два раза подряд", () => {
    const p: ProgressMap = new Map(ITEMS.filter((i) => i.stage === 0).map((i) => [i.key, LEARNED]));
    for (const progress of [p, ALL_LEARNED]) {
      for (let seed = 1; seed < 40; seed++) {
        const shows = planTimeSession(ITEMS, progress, seeded(seed));
        for (let i = 1; i < shows.length; i++) {
          expect(shows[i].item.key).not.toBe(shows[i - 1].item.key);
        }
      }
    }
  });

  it("озвучка — на знакомстве, диктанте и в задании со стрелками", () => {
    for (const s of everyShow(ALL_LEARNED, 15)) {
      const t = timeAudioText(s);
      if (["intro", "dictation", "clock"].includes(s.mode)) expect(t, s.mode).toBeTruthy();
      else expect(t, s.mode).toBeNull();
    }
  });

  it("ошибка возвращает задание позже и другим способом", () => {
    const shows = planTimeSession(ITEMS, ALL_LEARNED, seeded(7));
    const i = shows.findIndex((s) => s.mode === "choice");
    const next = withTimeRetry(shows, i, shows[i]);
    const added = next.filter((s) => s.item.key === shows[i].item.key);
    expect(next.length).toBeGreaterThan(shows.length);
    // повтор идёт не сразу и не выбором, а вводом
    expect(next.indexOf(added[added.length - 1])).toBeGreaterThan(i + 2);
    expect(added[added.length - 1].mode).toBe("typed");
    for (let k = 1; k < next.length; k++) expect(next[k].item.key).not.toBe(next[k - 1].item.key);
  });
});

describe("варианты", () => {
  it("во всех заданиях с выбором: 4 разных, верный один", () => {
    for (const s of everyShow(ALL_LEARNED, 25).filter((x) => x.mode === "choice")) {
      if (s.item.kind === "day" || s.item.kind === "often") continue;
      const { options, correct } = timeOptions(s, seeded(s.uid + s.item.id));
      expect(new Set(options).size, s.item.key).toBe(4);
      expect(options[correct]).toBe(phraseOf(s));
    }
  });

  it("у «без скольких» варианты отличаются минутами, а не часом", () => {
    const show = {
      uid: 3,
      item: ITEMS.find((i) => i.key === "t:m-20")!,
      mode: "choice",
      value: 40,
    } as TimeShow;
    const { options } = timeOptions(show, seeded(5));
    const minutes = new Set(options.map((o) => o.split(" ").slice(1, -1).join(" ")));
    expect(minutes.size).toBeGreaterThan(1);
  });

  it("слова: 4 разных, верное среди них", () => {
    for (const item of ITEMS.filter((i) => i.kind === "day" || i.kind === "often")) {
      for (const side of ["lt", "ru"] as const) {
        const { options, correct } = wordTimeOptions(item, side, seeded(item.id));
        expect(new Set(options).size).toBe(4);
        expect(options[correct]).toBeTruthy();
      }
    }
  });
});
