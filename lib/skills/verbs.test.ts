import { describe, expect, it } from "vitest";
import {
  GROUPS,
  PRONOUNS,
  VERBS,
  allForms,
  buildVerbItems,
  checkPronoun,
  formOfShow,
  groupsOf,
  planVerbSession,
  pronounOf,
  pronounOptions,
  verbAudioText,
  verbFormOptions,
  verbOf,
  verbStages,
  whoIsUnique,
  whoOptions,
  withVerbRetry,
  type VerbShow,
} from "./verbs";
import type { ProgressMap } from "./engine";

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const LEARNED = { answers_total: 5, answers_correct: 5, correct_streak: 5 };

describe("данные глаголов", () => {
  it("у каждого глагола 5 форм в каждом времени и три группы по правилу", () => {
    for (const verb of VERBS) {
      expect(verb.es, verb.lemma).toHaveLength(5);
      expect(verb.but, verb.lemma).toHaveLength(5);
      expect(verb.bus, verb.lemma).toHaveLength(5);
      // опечатка в любой форме выбрасывает глагол из группы — ловим её здесь
      expect(groupsOf(verb), verb.lemma).toHaveLength(3);
    }
  });

  it("в каждой группе есть из чего выбирать", () => {
    const items = buildVerbItems();
    for (const g of Object.keys(GROUPS)) {
      const item = items.find((i) => i.kind === "ending" && i.group === g)!;
      expect(item.kind === "ending" && item.verbs.length, g).toBeGreaterThanOrEqual(3);
    }
  });

  it("формы с листа: bėgti", () => {
    const b = VERBS.find((x) => x.lemma === "bėgti")!;
    expect(b.es).toEqual(["bėgu", "bėgi", "bėga", "bėgame", "bėgate"]);
    expect(groupsOf(b)).toEqual(["esa", "buto", "bus"]);
    expect(groupsOf(VERBS.find((x) => x.lemma === "mylėti")!)).toEqual(["esi", "buto", "bus"]);
    expect(groupsOf(VERBS.find((x) => x.lemma === "rašyti")!)).toEqual(["eso", "bute", "bus"]);
  });
});

describe("единицы и ступени", () => {
  const items = buildVerbItems();

  it("8 местоимений и по 5 лиц на 6 групп", () => {
    expect(items).toHaveLength(8 + 30);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
    for (const i of items) expect(i.key).toMatch(/^[a-z]{1,16}:[a-z0-9-]{1,32}$/);
    const s = verbStages(items, new Map());
    expect(s.map((x) => x.total)).toEqual([8, 5, 5, 5, 10, 5]);
    expect(s.map((x) => x.unlocked)).toEqual([true, false, false, false, false, false]);
  });

  it("свои глаголы — первыми", () => {
    const mine = buildVerbItems(new Set(["laukti"]));
    const esa = mine.find((i) => i.key === "v:esa-1sg")!;
    expect(esa.kind === "ending" && esa.verbs[0].lemma).toBe("laukti");
  });
});

describe("занятие", () => {
  const items = buildVerbItems();

  it("с нуля — 5 местоимений, сначала знакомство", () => {
    const shows = planVerbSession(items, new Map(), seeded());
    const keys = [...new Set(shows.map((s) => s.item.key))];
    expect(keys).toEqual(["v:p-as", "v:p-tu", "v:p-jis", "v:p-ji", "v:p-mes"]);
    for (const k of keys) expect(shows.find((s) => s.item.key === k)!.mode).toBe("intro");
  });

  it("окончания: знакомство, выбор, ввод, «кто?»; форма и местоимение согласованы", () => {
    const p: ProgressMap = new Map(items.filter((i) => i.stage === 0).map((i) => [i.key, LEARNED]));
    for (let seed = 1; seed < 20; seed++) {
      const shows = planVerbSession(items, p, seeded(seed));
      const endings = shows.filter((s) => s.item.kind === "ending");
      expect(endings.length).toBeGreaterThan(0);
      for (const s of endings) {
        expect(["intro", "choice", "typed", "who"]).toContain(s.mode);
        expect(verbOf(s)).not.toBeNull();
        const form = formOfShow(s);
        expect(form).toBeTruthy();
        if (s.item.kind === "ending") {
          expect(form.endsWith(GROUPS[s.item.group].endings[["1sg", "2sg", "3", "1pl", "2pl"].indexOf(s.item.person)])).toBe(true);
          if (s.item.person === "3") expect(["jis", "ji", "jie", "jos"]).toContain(pronounOf(s));
          if (s.item.person === "1sg") expect(pronounOf(s)).toBe("aš");
        }
        if (s.mode === "who") expect(whoIsUnique(s)).toBe(true);
      }
      for (let i = 1; i < shows.length; i++) expect(shows[i].item.key).not.toBe(shows[i - 1].item.key);
    }
  });

  it("«кто?» не задаётся по myli: у tu и jis одна форма", () => {
    const all: ProgressMap = new Map(items.map((i) => [i.key, LEARNED]));
    for (let seed = 1; seed < 60; seed++) {
      for (const s of planVerbSession(items, all, seeded(seed))) {
        if (s.item.kind === "ending" && s.item.group === "esi" && (s.item.person === "2sg" || s.item.person === "3")) {
          expect(s.mode).not.toBe("who");
        }
      }
    }
  });

  it("озвучка: местоимение и «aš bėgu» на знакомстве", () => {
    const p: ProgressMap = new Map(items.filter((i) => i.stage === 0).map((i) => [i.key, LEARNED]));
    const shows = planVerbSession(items, p, seeded(4));
    const intro = shows.find((s) => s.item.kind === "ending" && s.mode === "intro")!;
    expect(verbAudioText(intro)).toBe(`${pronounOf(intro)} ${formOfShow(intro)}`);
    const other = shows.find((s) => s.mode === "choice")!;
    expect(verbAudioText(other)).toBeNull();
  });

  it("ошибка — возврат позже", () => {
    const shows = planVerbSession(items, new Map(), seeded());
    const next = withVerbRetry(shows, 0, { ...shows[0], mode: "choice" });
    expect(next.length).toBeGreaterThanOrEqual(shows.length);
  });
});

describe("задания", () => {
  const show = (key: string, value: number): VerbShow => {
    const item = buildVerbItems().find((i) => i.key === key)!;
    return { uid: 1, item, mode: "choice", value };
  };

  it("выбор формы: 4 разных, верная среди них", () => {
    for (const key of ["v:esa-1sg", "v:esi-3", "v:eso-2pl", "v:buto-1pl", "v:bute-2sg", "v:bus-3"]) {
      for (let value = 0; value < 30; value += 10) {
        const s = show(key, value);
        const { options, correct } = verbFormOptions(s, seeded(value + 1));
        expect(new Set(options).size).toBe(4);
        expect(options[correct]).toBe(formOfShow(s));
        expect(options.every((o) => allForms(verbOf(s)!).includes(o))).toBe(true);
      }
    }
  });

  it("«кто?» — верный вариант по лицу", () => {
    expect(whoOptions(show("v:esa-1pl", 0)).correct).toBe(3);
    expect(whoOptions(show("v:esa-3", 0)).options[2]).toBe("jis / ji / jie / jos");
  });

  it("местоимения", () => {
    expect(checkPronoun("jūs", "jūs")).toBe("correct");
    expect(checkPronoun("jus", "jūs")).toBe("diacritic-warning");
    expect(checkPronoun("as", "aš")).toBe("diacritic-warning");
    expect(checkPronoun("jie", "jos")).toBe("wrong");
    expect(checkPronoun("ji", "jis")).toBe("wrong");
    expect(checkPronoun("", "aš")).toBe("wrong");
    for (const p of PRONOUNS) {
      const { options, correct } = pronounOptions(p, "ru", seeded(p.lt.length));
      expect(new Set(options).size).toBe(4);
      expect(options[correct]).toBe(p.ru);
    }
  });
});
