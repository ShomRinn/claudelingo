import { describe, expect, it } from "vitest";
import { morphResponseSchema, paradigmForPos } from "./fill";
import { NOUN_FORM_KEYS, VERB_FORM_KEYS } from "./types";

const nounForms = Object.fromEntries(NOUN_FORM_KEYS.map((k) => [k, "forma"]));
const verbForms = Object.fromEntries(VERB_FORM_KEYS.map((k) => [k, "forma"]));

describe("morphResponseSchema", () => {
  it("принимает pos + forms, отвергает мусорный pos", () => {
    expect(morphResponseSchema.parse({ pos: "noun", forms: nounForms })).toBeTruthy();
    expect(() => morphResponseSchema.parse({ pos: "daiktavardis", forms: {} })).toThrow();
    expect(() => morphResponseSchema.parse({ pos: "noun" })).toThrow();
  });
});

describe("paradigmForPos", () => {
  it("noun: полные 14 форм проходят", () => {
    expect(paradigmForPos("noun", nounForms)).toEqual(nounForms);
  });

  it("noun: неполная или с чужим ключом — ошибка", () => {
    const incomplete = { ...nounForms };
    delete incomplete.dgs_sauksm;
    expect(() => paradigmForPos("noun", incomplete)).toThrow("неполная");
    expect(() => paradigmForPos("noun", { ...nounForms, es_1sg: "x" })).toThrow(
      "неизвестные ключи",
    );
  });

  it("verb: полные 18 форм проходят, именные ключи — ошибка", () => {
    expect(paradigmForPos("verb", verbForms)).toEqual(verbForms);
    expect(() => paradigmForPos("verb", { ...verbForms, vns_kas: "x" })).toThrow(
      "неизвестные ключи",
    );
  });

  it("несклоняемые: только пустые forms", () => {
    expect(paradigmForPos("adverb", {})).toEqual({});
    expect(paradigmForPos("phrase", {})).toEqual({});
    expect(() => paradigmForPos("adverb", { vns_kas: "x" })).toThrow("не склоняется");
  });

  it("adjective склоняется как существительное", () => {
    expect(paradigmForPos("adjective", nounForms)).toEqual(nounForms);
    expect(() => paradigmForPos("adjective", {})).toThrow("неполная");
  });
});
