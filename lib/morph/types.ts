/**
 * Типы морфологии (шаг 38). Ключи words.morphology — по docs/database.md:
 * существительные — <число>_<падеж>, глаголы — <время>_<лицо>.
 */

/** Часть речи в words.pos. */
export type Pos =
  | "noun"
  | "verb"
  | "adjective"
  | "adverb"
  | "pronoun"
  | "numeral"
  | "preposition"
  | "conjunction"
  | "particle"
  | "phrase";

/** Числа: vienaskaita (ед.) и daugiskaita (мн.). */
export const NUMBERS = ["vns", "dgs"] as const;
export type NumberKey = (typeof NUMBERS)[number];

/** Падежи в порядке школьной таблицы (kas? ko? kam? ką? kuo? kur? o!). */
export const CASES = ["kas", "ko", "kam", "ka", "kuo", "kur", "sauksm"] as const;
export type CaseKey = (typeof CASES)[number];

/** Русские подписи падежей — для UI дриллов. */
export const CASE_LABELS: Record<CaseKey, string> = {
  kas: "vardininkas (кто? что?)",
  ko: "kilmininkas (кого? чего?)",
  kam: "naudininkas (кому? чему?)",
  ka: "galininkas (кого? что?)",
  kuo: "įnagininkas (кем? чем?)",
  kur: "vietininkas (где? в чём?)",
  sauksm: "šauksmininkas (обращение)",
};

/** Короткие вопросы падежей — там, где литовский термин только мешает. */
export const CASE_QUESTIONS: Record<CaseKey, string> = {
  kas: "кто? что?",
  ko: "кого? чего?",
  kam: "кому? чему?",
  ka: "кого? что? (вин.)",
  kuo: "кем? чем?",
  kur: "где?",
  sauksm: "обращение",
};

export type NounFormKey = `${NumberKey}_${CaseKey}`;

/** Все 14 ключей именной парадигмы (7 падежей × 2 числа). */
export const NOUN_FORM_KEYS: NounFormKey[] = NUMBERS.flatMap((n) =>
  CASES.map((c) => `${n}_${c}` as NounFormKey),
);

/** Времена: esamasis, būtasis, būsimasis. */
export const TENSES = ["es", "but", "bus"] as const;
export type TenseKey = (typeof TENSES)[number];

export const PERSONS = ["1sg", "2sg", "3sg", "1pl", "2pl", "3pl"] as const;
export type PersonKey = (typeof PERSONS)[number];

export type VerbFormKey = `${TenseKey}_${PersonKey}`;

/** Все 18 ключей глагольной парадигмы (3 времени × 6 лиц). */
export const VERB_FORM_KEYS: VerbFormKey[] = TENSES.flatMap((t) =>
  PERSONS.map((p) => `${t}_${p}` as VerbFormKey),
);

/** Частично заполненные парадигмы (морфология добавляется постепенно). */
export type NounParadigm = Partial<Record<NounFormKey, string>>;
export type VerbParadigm = Partial<Record<VerbFormKey, string>>;
export type Paradigm = NounParadigm | VerbParadigm;

/** Полная именная парадигма: все 14 форм — непустые строки. */
export type CompleteNounParadigm = Record<NounFormKey, string>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Type guard: у слова заполнены все 14 именных форм. */
export function isCompleteNounParadigm(value: unknown): value is CompleteNounParadigm {
  if (!isRecord(value)) return false;
  return NOUN_FORM_KEYS.every(
    (key) => typeof value[key] === "string" && (value[key] as string).trim().length > 0,
  );
}

/** Type guard: у глагола заполнены все 18 форм трёх времён. */
export function isCompleteVerbParadigm(
  value: unknown,
): value is Record<VerbFormKey, string> {
  if (!isRecord(value)) return false;
  return VERB_FORM_KEYS.every(
    (key) => typeof value[key] === "string" && (value[key] as string).trim().length > 0,
  );
}
