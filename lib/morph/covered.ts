import { CASES, TENSES, type CaseKey, type TenseKey } from "./types";

/**
 * Пройденная грамматика: какие падежи и времена уже введены программой к
 * данной главе. Практика урока не должна спрашивать формы, которые ученик
 * ещё не видел (падежные задания в уроке про алфавит — реальный баг).
 */

/** Маркеры тем: литовский термин или русское название из оглавления. */
const CASE_MARKERS: Record<CaseKey, RegExp> = {
  kas: /vardinink|именительн/i,
  ko: /kilminink|родительн/i,
  kam: /naudinink|дательн/i,
  ka: /galinink|винительн/i,
  kuo: /[įi]naginink|творительн/i,
  kur: /vietinink|местный падеж|локатив/i,
  sauksm: /[šs]auksminink|звательн/i,
};

const TENSE_MARKERS: Record<TenseKey, RegExp> = {
  // \w кириллицу не матчит — окончания прилагательных перечислены явно
  es: /esamasis|настоящ[а-яё]* врем/i,
  but: /b[ūu]tasis|прошедш[а-яё]* врем/i,
  bus: /b[ūu]simasis|будущ[а-яё]* врем/i,
};

/** Ключи грамматики (kas, ko, …, es, but, bus), упомянутые в тексте. */
export function coveredGrammarKeys(text: string): Set<string> {
  const covered = new Set<string>();
  for (const c of CASES) if (CASE_MARKERS[c].test(text)) covered.add(c);
  for (const t of TENSES) if (TENSE_MARKERS[t].test(text)) covered.add(t);
  // тема «склонение целиком» (таблица всех падежей) — вводит всю ось;
  // одиночное слово «падеж» из названия конкретного падежа так не считается
  if (/склонени|таблица падежей|все падежи|linksniai/i.test(text)) {
    for (const c of CASES) covered.add(c);
  }
  // множественное число — отдельная тема: до неё спрашиваем только ед. ч.
  if (/множественн|мн\. ?ч|daugiskait/i.test(text)) covered.add("dgs");
  return covered;
}

/**
 * Допустимость ключа формы: `vns_ko` требует пройденного ko, `es_1sg` —
 * пройденного настоящего времени. Именительный (kas) — словарная форма,
 * она известна с первого слова и разрешена всегда.
 */
export function isFormKeyCovered(formKey: string, covered: Set<string>): boolean {
  const head = formKey.split("_")[0];
  if (head === "vns" || head === "dgs") {
    if (head === "dgs" && !covered.has("dgs")) return false;
    const caseKey = formKey.slice(head.length + 1);
    if (caseKey === "kas") return true;
    return covered.has(caseKey);
  }
  // глагольные ключи: es_1sg / but_3pl / bus_…
  return covered.has(head);
}
