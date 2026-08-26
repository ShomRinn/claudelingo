import { describe, expect, it } from "vitest";
import {
  checkClozeAnswer,
  clozeTask,
  CLOZE_TEMPLATES,
  pickClozeTasks,
} from "./cloze";
import type { FormWord } from "./generate";
import { CASES, NOUN_FORM_KEYS } from "./types";

function lcg(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const NAMAS: FormWord = {
  id: 1,
  lemma: "namas",
  ru: "дом",
  pos: "noun",
  morphology: Object.fromEntries(NOUN_FORM_KEYS.map((k) => [k, `namas-${k}`])),
};

const GATVE: FormWord = {
  id: 2,
  lemma: "gatvė",
  ru: "улица",
  pos: "noun",
  morphology: Object.fromEntries(NOUN_FORM_KEYS.map((k) => [k, `gatvė-${k}`])),
};

const ADVERB: FormWord = { id: 9, lemma: "čia", ru: "здесь", pos: "adverb", morphology: {} };

describe("CLOZE_TEMPLATES", () => {
  it("валидные падежи, пропуск в каждом, есть предлоги и глаголы", () => {
    for (const t of CLOZE_TEMPLATES) {
      expect(CASES).toContain(t.caseKey);
      expect(t.lt).toContain("___");
      expect(t.governor).toContain("+");
    }
    expect(CLOZE_TEMPLATES.some((t) => t.governor.startsWith("į "))).toBe(true);
    expect(CLOZE_TEMPLATES.some((t) => t.governor.startsWith("laukti"))).toBe(true);
  });
});

describe("clozeTask: форма всегда из парадигмы и соответствует управлению", () => {
  it("по каждому шаблону и обоим числам", () => {
    for (const template of CLOZE_TEMPLATES) {
      for (const plural of [false, true]) {
        const task = clozeTask(NAMAS, template, plural)!;
        expect(task).not.toBeNull();
        const expectedKey = `${plural ? "dgs" : "vns"}_${template.caseKey}`;
        expect(task.targetKey).toBe(expectedKey);
        // форма ровно из парадигмы, из клетки управляемого падежа
        expect(task.expected).toBe(NAMAS.morphology![expectedKey]);
      }
    }
  });

  it("без полной парадигмы — null", () => {
    expect(clozeTask(ADVERB, CLOZE_TEMPLATES[0], false)).toBeNull();
  });
});

describe("pickClozeTasks", () => {
  it("count заданий без повторов пар (слово, шаблон)", () => {
    const tasks = pickClozeTasks([NAMAS, GATVE], 12, lcg(3));
    expect(tasks).toHaveLength(12);
    const pairs = tasks.map((t) => `${t.wordId}:${t.template.id}`);
    expect(new Set(pairs).size).toBe(12);
    for (const t of tasks) {
      const word = t.wordId === 1 ? NAMAS : GATVE;
      expect(t.expected).toBe(word.morphology![t.targetKey]);
    }
  });

  it("кастомные шаблоны (например, от LLM) подключаются параметром", () => {
    const custom = [{ id: "x", governor: "už + galininkas", caseKey: "ka" as const, lt: "Ačiū už ___ .", ru: "Спасибо за ..." }];
    const tasks = pickClozeTasks([NAMAS], 1, lcg(1), custom);
    expect(tasks[0].template.id).toBe("x");
    expect(tasks[0].targetKey.endsWith("_ka")).toBe(true);
  });

  it("нет годных слов — пусто", () => {
    expect(pickClozeTasks([ADVERB], 5)).toHaveLength(0);
  });
});

describe("checkClozeAnswer", () => {
  it("умная проверка с правилом п.26 на формах слова", () => {
    const sunus: FormWord = {
      id: 3,
      lemma: "sūnus",
      ru: "сын",
      pos: "noun",
      morphology: {
        ...Object.fromEntries(NOUN_FORM_KEYS.map((k) => [k, `s-${k}`])),
        vns_kas: "sūnus",
        dgs_kas: "sūnūs",
      },
    };
    const task = clozeTask(sunus, CLOZE_TEMPLATES[0], false)!; // į + ka
    expect(checkClozeAnswer(sunus.morphology!.vns_ka, task)).toBe("correct");
    // а на клетке vardininkas мн.ч. — коллизия sūnus/sūnūs даёт wrong
    const nomTask = { ...task, targetKey: "dgs_kas", expected: "sūnūs" };
    expect(checkClozeAnswer("sūnus", nomTask)).toBe("wrong");
  });
});
