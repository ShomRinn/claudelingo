import { z } from "zod";
import {
  isCompleteNounParadigm,
  isCompleteVerbParadigm,
  NOUN_FORM_KEYS,
  VERB_FORM_KEYS,
  type Paradigm,
  type Pos,
} from "./types";

/**
 * Заполнение парадигм (шаг 39): Sonnet возвращает pos + формы строго по
 * схеме, Haiku проверяет каждую форму; в words пишем только validated.
 */

const POS_VALUES = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "pronoun",
  "numeral",
  "preposition",
  "conjunction",
  "particle",
  "phrase",
] as const;

export const morphResponseSchema = z.object({
  pos: z.enum(POS_VALUES),
  forms: z.record(z.string(), z.string()),
});

export type MorphResponse = z.infer<typeof morphResponseSchema>;

/** Склоняемые как существительное (14 форм) части речи. */
const NOUN_LIKE: Pos[] = ["noun", "adjective"];

/**
 * Строгая проверка форм по части речи: ключи только из схемы, парадигма
 * полная. Несклоняемые части речи обязаны прийти с пустыми forms.
 * Возвращает парадигму для записи или бросает с человеческим объяснением.
 */
export function paradigmForPos(pos: Pos, forms: Record<string, string>): Paradigm {
  if (NOUN_LIKE.includes(pos)) {
    const unknown = Object.keys(forms).filter(
      (k) => !NOUN_FORM_KEYS.includes(k as (typeof NOUN_FORM_KEYS)[number]),
    );
    if (unknown.length > 0) {
      throw new Error(`неизвестные ключи именной парадигмы: ${unknown.join(", ")}`);
    }
    if (!isCompleteNounParadigm(forms)) {
      throw new Error("именная парадигма неполная: нужны все 14 форм (vns/dgs × 7 падежей)");
    }
    return forms;
  }
  if (pos === "verb") {
    const unknown = Object.keys(forms).filter(
      (k) => !VERB_FORM_KEYS.includes(k as (typeof VERB_FORM_KEYS)[number]),
    );
    if (unknown.length > 0) {
      throw new Error(`неизвестные ключи глагольной парадигмы: ${unknown.join(", ")}`);
    }
    if (!isCompleteVerbParadigm(forms)) {
      throw new Error("глагольная парадигма неполная: нужны все 18 форм (3 времени × 6 лиц)");
    }
    return forms;
  }
  if (Object.keys(forms).length > 0) {
    throw new Error(`часть речи «${pos}» не склоняется — forms должны быть пустыми`);
  }
  return {};
}

export function buildMorphSystemPrompt(): string {
  return [
    "Ты — морфолог литовского языка. Тебе дают лемму (словарную форму) и русский перевод.",
    "Определи часть речи и верни СТРОГО один JSON-объект без markdown-заборов:",
    '{"pos": "noun|verb|adjective|adverb|pronoun|numeral|preposition|conjunction|particle|phrase", "forms": {...}}',
    "",
    "Правила для forms:",
    "- noun и adjective (м.р. по лемме): ВСЕ 14 форм с ключами <число>_<падеж>; число: vns | dgs; падеж: kas (vardininkas), ko (kilmininkas), kam (naudininkas), ka (galininkas), kuo (įnagininkas), kur (vietininkas), sauksm (šauksmininkas).",
    '  Пример: {"vns_kas": "namas", "vns_ko": "namo", ..., "dgs_kur": "namuose", "dgs_sauksm": "namai"}',
    "- verb: ВСЕ 18 форм с ключами <время>_<лицо>; время: es (esamasis), but (būtasis kartinis), bus (būsimasis); лицо: 1sg 2sg 3sg 1pl 2pl 3pl.",
    '  Пример: {"es_1sg": "einu", "es_2sg": "eini", ..., "bus_3pl": "eis"}',
    "- остальные части речи (наречия, частицы, предлоги, устойчивые фразы, пары «a / b»): forms — ПУСТОЙ объект {}.",
    "",
    "- Формы пиши строго стандартной орфографией с диакритикой букв (ą ę į ų ū č š ž ė), БЕЗ знаков ударения.",
    "- Никакого текста вне JSON.",
  ].join("\n");
}

export function buildMorphUserPrompt(lemma: string, ru: string): string {
  return `Лемма: ${lemma}\nПеревод: ${ru}\nВерни pos и forms.`;
}

export function buildMorphValidatorSystemPrompt(): string {
  return [
    "Ты — корректор литовской морфологии. Тебе дают лемму, часть речи и парадигму словоформ JSON.",
    "Ключи: <число>_<падеж> для имён (vns/dgs; kas=vardininkas, ko=kilmininkas, kam=naudininkas, ka=galininkas, kuo=įnagininkas, kur=vietininkas, sauksm=šauksmininkas) или <время>_<лицо> для глаголов (es/but/bus × 1sg…3pl).",
    "Проверь КАЖДУЮ форму: правильное ли это окончание для данной леммы в данной клетке парадигмы, верна ли диакритика.",
    'Верни строго один JSON: {"ok": true} — если все формы верны, или {"ok": false, "errors": ["ключ: что не так и как правильно", ...]}.',
  ].join("\n");
}
