import { describe, expect, it } from "vitest";
import { cellLabel, checkTransformAnswer, pickTransformTasks, transformTask } from "./transform";
import type { FormWord } from "./generate";
import { NOUN_FORM_KEYS } from "./types";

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
  morphology: {
    vns_kas: "namas", vns_ko: "namo", vns_kam: "namui", vns_ka: "namą",
    vns_kuo: "namu", vns_kur: "name", vns_sauksm: "name",
    dgs_kas: "namai", dgs_ko: "namų", dgs_kam: "namams", dgs_ka: "namus",
    dgs_kuo: "namais", dgs_kur: "namuose", dgs_sauksm: "namai",
  },
};

describe("transformTask: охват всех пар клеток", () => {
  it("для полной парадигмы любая пара разных форм даёт валидное задание", () => {
    let valid = 0;
    let degenerate = 0;
    for (const from of NOUN_FORM_KEYS) {
      for (const to of NOUN_FORM_KEYS) {
        const task = transformTask(NAMAS, from, to);
        if (from === to) {
          expect(task).toBeNull();
          continue;
        }
        const m = NAMAS.morphology!;
        if (m[from] === m[to]) {
          // формы-омонимы (name=name, namai=namai) — задание вырождено
          expect(task).toBeNull();
          degenerate++;
          continue;
        }
        expect(task).not.toBeNull();
        expect(task!.given).toBe(m[from]);
        expect(task!.expected).toBe(m[to]);
        valid++;
      }
    }
    expect(valid).toBeGreaterThan(150); // 14×13 минус омонимичные пары
    expect(degenerate).toBeGreaterThan(0); // у namas они есть (name, namai)
  });

  it("неполная парадигма — null", () => {
    const incomplete = { ...NAMAS, morphology: { vns_kas: "namas" } };
    expect(transformTask(incomplete, "vns_kas", "vns_ko")).toBeNull();
  });

  it("подписи клеток человеческие", () => {
    expect(cellLabel("dgs_ko")).toBe("kilmininkas (кого? чего?), мн. ч.");
    expect(cellLabel("vns_kas")).toBe("vardininkas (кто? что?), ед. ч.");
  });
});

describe("pickTransformTasks", () => {
  it("набирает count без повторов троек; пусто без годных слов", () => {
    const tasks = pickTransformTasks([NAMAS], 10, lcg(5));
    expect(tasks).toHaveLength(10);
    const triples = tasks.map((t) => `${t.wordId}:${t.fromKey}:${t.toKey}`);
    expect(new Set(triples).size).toBe(10);
    expect(pickTransformTasks([], 10)).toHaveLength(0);
    expect(
      pickTransformTasks([{ id: 2, lemma: "čia", ru: "здесь", pos: "adverb", morphology: {} }], 5),
    ).toHaveLength(0);
  });
});

describe("checkTransformAnswer", () => {
  const task = transformTask(NAMAS, "vns_kas", "dgs_kur")!;

  it("верно / опечатка / потеря диакритики с коллизией формы", () => {
    expect(checkTransformAnswer("namuose", task)).toBe("correct");
    expect(checkTransformAnswer("namuosee", task)).toBe("typo");
    // «namą» без диакритики — «nama» — не форма слова: предупреждение
    const toKa = transformTask(NAMAS, "vns_kas", "vns_ka")!;
    expect(checkTransformAnswer("nama", toKa)).toBe("diacritic-warning");
    expect(checkTransformAnswer("kavinė", task)).toBe("wrong");
  });
});
