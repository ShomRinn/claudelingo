import { describe, expect, it } from "vitest";
import {
  isCompleteNounParadigm,
  isCompleteVerbParadigm,
  NOUN_FORM_KEYS,
  VERB_FORM_KEYS,
} from "./types";

/** Полная парадигма «namas» (1-е склонение, по учебнику). */
const NAMAS: Record<string, string> = {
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
};

describe("ключи парадигм", () => {
  it("14 именных и 18 глагольных ключей", () => {
    expect(NOUN_FORM_KEYS).toHaveLength(14);
    expect(NOUN_FORM_KEYS).toContain("vns_kas");
    expect(NOUN_FORM_KEYS).toContain("dgs_sauksm");
    expect(VERB_FORM_KEYS).toHaveLength(18);
    expect(VERB_FORM_KEYS).toContain("es_1sg");
    expect(VERB_FORM_KEYS).toContain("bus_3pl");
  });
});

describe("isCompleteNounParadigm", () => {
  it("полная парадигма проходит", () => {
    expect(isCompleteNounParadigm(NAMAS)).toBe(true);
  });

  it("неполная (без dgs_kur) не проходит", () => {
    const incomplete = { ...NAMAS };
    delete incomplete.dgs_kur;
    expect(isCompleteNounParadigm(incomplete)).toBe(false);
  });

  it("пустая строка в форме — не полная", () => {
    expect(isCompleteNounParadigm({ ...NAMAS, vns_ka: "  " })).toBe(false);
  });

  it("не-строка в форме — не полная", () => {
    expect(isCompleteNounParadigm({ ...NAMAS, vns_kas: 42 })).toBe(false);
  });

  it("мусор не проходит", () => {
    expect(isCompleteNounParadigm(null)).toBe(false);
    expect(isCompleteNounParadigm(undefined)).toBe(false);
    expect(isCompleteNounParadigm("namas")).toBe(false);
    expect(isCompleteNounParadigm([])).toBe(false);
    expect(isCompleteNounParadigm({})).toBe(false);
  });

  it("лишние ключи не мешают полноте", () => {
    expect(isCompleteNounParadigm({ ...NAMAS, note: "kirčiuotė 4" })).toBe(true);
  });
});

describe("isCompleteVerbParadigm", () => {
  const EITI = Object.fromEntries(VERB_FORM_KEYS.map((k) => [k, "forma"]));

  it("полная глагольная парадигма проходит, неполная — нет", () => {
    expect(isCompleteVerbParadigm(EITI)).toBe(true);
    const incomplete = { ...EITI };
    delete incomplete.es_1sg;
    expect(isCompleteVerbParadigm(incomplete)).toBe(false);
    expect(isCompleteVerbParadigm(NAMAS)).toBe(false);
  });
});
