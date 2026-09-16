import {
  planSkillSession,
  shuffle,
  summarizeStages,
  withRetry as engineWithRetry,
  type ProgressMap,
  type RetryModes,
  type SkillItem,
  type SkillShow,
  type SkillStage,
  type StageSummary,
} from "./engine";

/**
 * Тренажёр «Глаголы»: сначала слова «кто» (aš, tu, jis…), потом окончания
 * глагола по лицам — настоящее время трёх типов (bėga, myli, žino),
 * прошедшее и будущее. Окончание учится как правило для типа глагола на
 * разных глаголах.
 *
 * Глаголы — встроенный набор частых глаголов с проверенными формами:
 * в словаре их мало и формы глаголов там заполнены с ошибками. Глаголы,
 * которые есть в словаре ученика, идут первыми.
 */

export type Pronoun = { code: string; lt: string; ru: string };

export const PRONOUNS: Pronoun[] = [
  { code: "as", lt: "aš", ru: "я" },
  { code: "tu", lt: "tu", ru: "ты" },
  { code: "jis", lt: "jis", ru: "он" },
  { code: "ji", lt: "ji", ru: "она" },
  { code: "mes", lt: "mes", ru: "мы" },
  { code: "jus", lt: "jūs", ru: "вы" },
  { code: "jie", lt: "jie", ru: "они (мужчины или все вместе)" },
  { code: "jos", lt: "jos", ru: "они (только женщины)" },
];

/** Лица глагола: у 3-го лица одна форма на jis, ji, jie, jos. */
export type Person = "1sg" | "2sg" | "3" | "1pl" | "2pl";
export const PERSONS: Person[] = ["1sg", "2sg", "3", "1pl", "2pl"];

const PERSON_PRONOUNS: Record<Person, string[]> = {
  "1sg": ["aš"],
  "2sg": ["tu"],
  "3": ["jis", "ji", "jie", "jos"],
  "1pl": ["mes"],
  "2pl": ["jūs"],
};

export const WHO_OPTIONS = ["aš", "tu", "jis / ji / jie / jos", "mes", "jūs"];

/** Группа форм: время и тип глагола. */
export type Group = "esa" | "esi" | "eso" | "buto" | "bute" | "bus";

type GroupInfo = {
  title: string;
  /** когда — подпись в задании */
  when: string;
  stage: number;
  /** окончания по лицам 1sg, 2sg, 3, 1pl, 2pl */
  endings: [string, string, string, string, string];
  /** глагол-образец для названия ступени */
  sample: string;
};

export const GROUPS: Record<Group, GroupInfo> = {
  esa: { title: "Сейчас · как bėga", when: "Сейчас", stage: 1, endings: ["u", "i", "a", "ame", "ate"], sample: "bėgti" },
  esi: { title: "Сейчас · как myli", when: "Сейчас", stage: 2, endings: ["iu", "i", "i", "ime", "ite"], sample: "mylėti" },
  eso: { title: "Сейчас · как žino", when: "Сейчас", stage: 3, endings: ["au", "ai", "o", "ome", "ote"], sample: "žinoti" },
  buto: { title: "Вчера · как bėgo", when: "Вчера (прошлое)", stage: 4, endings: ["au", "ai", "o", "ome", "ote"], sample: "bėgti" },
  bute: { title: "Вчера · как rašė", when: "Вчера (прошлое)", stage: 4, endings: ["iau", "ei", "ė", "ėme", "ėte"], sample: "rašyti" },
  bus: { title: "Завтра", when: "Завтра (будущее)", stage: 5, endings: ["siu", "si", "s", "sime", "site"], sample: "bėgti" },
};

const GROUP_ORDER: Group[] = ["esa", "esi", "eso", "buto", "bute", "bus"];

export const VERB_STAGES: SkillStage[] = [
  { index: 0, title: "Кто: aš, tu, jis…" },
  { index: 1, title: "Сейчас · bėgu, bėgi, bėga" },
  { index: 2, title: "Сейчас · myliu, myli" },
  { index: 3, title: "Сейчас · žinau, žino" },
  { index: 4, title: "Вчера · bėgau, rašiau" },
  { index: 5, title: "Завтра · bėgsiu, bėgs" },
];

export type Verb = {
  lemma: string;
  ru: string;
  /** настоящее, прошедшее, будущее: 1sg, 2sg, 3, 1pl, 2pl */
  es: string[];
  but: string[];
  bus: string[];
};

const v = (lemma: string, ru: string, es: string, but: string, bus: string): Verb => ({
  lemma,
  ru,
  es: es.split(" "),
  but: but.split(" "),
  bus: bus.split(" "),
});

export const VERBS: Verb[] = [
  v("bėgti", "бежать", "bėgu bėgi bėga bėgame bėgate", "bėgau bėgai bėgo bėgome bėgote", "bėgsiu bėgsi bėgs bėgsime bėgsite"),
  v("dirbti", "работать", "dirbu dirbi dirba dirbame dirbate", "dirbau dirbai dirbo dirbome dirbote", "dirbsiu dirbsi dirbs dirbsime dirbsite"),
  v("gyventi", "жить", "gyvenu gyveni gyvena gyvename gyvenate", "gyvenau gyvenai gyveno gyvenome gyvenote", "gyvensiu gyvensi gyvens gyvensime gyvensite"),
  v("eiti", "идти", "einu eini eina einame einate", "ėjau ėjai ėjo ėjome ėjote", "eisiu eisi eis eisime eisite"),
  v("važiuoti", "ехать", "važiuoju važiuoji važiuoja važiuojame važiuojate", "važiavau važiavai važiavo važiavome važiavote", "važiuosiu važiuosi važiuos važiuosime važiuosite"),
  v("pirkti", "покупать", "perku perki perka perkame perkate", "pirkau pirkai pirko pirkome pirkote", "pirksiu pirksi pirks pirksime pirksite"),
  v("kalbėti", "говорить", "kalbu kalbi kalba kalbame kalbate", "kalbėjau kalbėjai kalbėjo kalbėjome kalbėjote", "kalbėsiu kalbėsi kalbės kalbėsime kalbėsite"),
  v("dainuoti", "петь", "dainuoju dainuoji dainuoja dainuojame dainuojate", "dainavau dainavai dainavo dainavome dainavote", "dainuosiu dainuosi dainuos dainuosime dainuosite"),
  v("keliauti", "путешествовать", "keliauju keliauji keliauja keliaujame keliaujate", "keliavau keliavai keliavo keliavome keliavote", "keliausiu keliausi keliaus keliausime keliausite"),
  v("laukti", "ждать", "laukiu lauki laukia laukiame laukiate", "laukiau laukei laukė laukėme laukėte", "lauksiu lauksi lauks lauksime lauksite"),
  v("gerti", "пить", "geriu geri geria geriame geriate", "gėriau gėrei gėrė gėrėme gėrėte", "gersiu gersi gers gersime gersite"),
  v("mylėti", "любить", "myliu myli myli mylime mylite", "mylėjau mylėjai mylėjo mylėjome mylėjote", "mylėsiu mylėsi mylės mylėsime mylėsite"),
  v("turėti", "иметь", "turiu turi turi turime turite", "turėjau turėjai turėjo turėjome turėjote", "turėsiu turėsi turės turėsime turėsite"),
  v("norėti", "хотеть", "noriu nori nori norime norite", "norėjau norėjai norėjo norėjome norėjote", "norėsiu norėsi norės norėsime norėsite"),
  v("galėti", "мочь", "galiu gali gali galime galite", "galėjau galėjai galėjo galėjome galėjote", "galėsiu galėsi galės galėsime galėsite"),
  v("tikėti", "верить", "tikiu tiki tiki tikime tikite", "tikėjau tikėjai tikėjo tikėjome tikėjote", "tikėsiu tikėsi tikės tikėsime tikėsite"),
  v("žinoti", "знать", "žinau žinai žino žinome žinote", "žinojau žinojai žinojo žinojome žinojote", "žinosiu žinosi žinos žinosime žinosite"),
  v("ieškoti", "искать", "ieškau ieškai ieško ieškome ieškote", "ieškojau ieškojai ieškojo ieškojome ieškojote", "ieškosiu ieškosi ieškos ieškosime ieškosite"),
  v("skaityti", "читать", "skaitau skaitai skaito skaitome skaitote", "skaičiau skaitei skaitė skaitėme skaitėte", "skaitysiu skaitysi skaitys skaitysime skaitysite"),
  v("rašyti", "писать", "rašau rašai rašo rašome rašote", "rašiau rašei rašė rašėme rašėte", "rašysiu rašysi rašys rašysime rašysite"),
  v("valgyti", "есть (кушать)", "valgau valgai valgo valgome valgote", "valgiau valgei valgė valgėme valgėte", "valgysiu valgysi valgys valgysime valgysite"),
  v("lankyti", "посещать", "lankau lankai lanko lankome lankote", "lankiau lankei lankė lankėme lankėte", "lankysiu lankysi lankys lankysime lankysite"),
];

function tenseOf(g: Group): "es" | "but" | "bus" {
  return g.startsWith("es") ? "es" : g.startsWith("but") ? "but" : "bus";
}

/** Глагол подходит группе, если все его формы кончаются по правилу. */
export function fitsGroup(verb: Verb, g: Group): boolean {
  const forms = verb[tenseOf(g)];
  return GROUPS[g].endings.every((e, i) => forms[i]?.endsWith(e));
}

export function groupsOf(verb: Verb): Group[] {
  // тип настоящего: 3-е лицо на -a, -i, -o (bėga, myli, žino)
  const es3 = verb.es[2];
  const present: Group | null = es3.endsWith("a") ? "esa" : es3.endsWith("i") ? "esi" : es3.endsWith("o") ? "eso" : null;
  const past: Group = verb.but[2].endsWith("ė") ? "bute" : "buto";
  return [present, past, "bus" as Group].filter((g): g is Group => g !== null && fitsGroup(verb, g));
}

export type VerbItem = SkillItem &
  (
    | { kind: "pronoun"; pronoun: Pronoun }
    | { kind: "ending"; group: Group; person: Person; verbs: Verb[] }
  );

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/**
 * Единицы учёбы. known — леммы глаголов из словаря ученика: они идут в
 * задания в первую очередь.
 */
export function buildVerbItems(known: Set<string> = new Set()): VerbItem[] {
  const items: DistributiveOmit<VerbItem, "id">[] = PRONOUNS.map((pronoun) => ({
    key: `v:p-${pronoun.code}`,
    stage: 0,
    kind: "pronoun" as const,
    pronoun,
  }));
  for (const g of GROUP_ORDER) {
    const fit = VERBS.filter((verb) => groupsOf(verb).includes(g));
    const mine = fit.filter((verb) => known.has(verb.lemma));
    // свои глаголы — первыми, но не одни: разнообразие нужно правилу
    const verbs = [...mine, ...fit.filter((verb) => !known.has(verb.lemma))];
    for (const person of PERSONS) {
      items.push({ key: `v:${g}-${person}`, stage: GROUPS[g].stage, kind: "ending", group: g, person, verbs });
    }
  }
  return items.map((item, i) => ({ ...item, id: i + 1 }) as VerbItem);
}

export type VerbShow = SkillShow<VerbItem>;

export const VERBS_IN_PROGRESS = 5;

export function verbStages(items: VerbItem[], progress: ProgressMap): StageSummary[] {
  return summarizeStages(VERB_STAGES, items, progress);
}

/**
 * value задания на окончание: номер глагола в списке единицы × 10 +
 * какое местоимение показать для 3-го лица (jis, ji, jie, jos).
 */
function pickVerbValue(item: VerbItem, rng: () => number): number {
  if (item.kind !== "ending") return 0;
  // свои глаголы (в начале списка) выпадают чаще
  const n = item.verbs.length;
  const index = Math.min(n - 1, Math.floor(rng() * rng() * n));
  return index * 10 + Math.floor(rng() * PERSON_PRONOUNS[item.person].length);
}

export function verbOf(show: VerbShow): Verb | null {
  if (show.item.kind !== "ending") return null;
  return show.item.verbs[Math.floor(show.value / 10)] ?? show.item.verbs[0] ?? null;
}

export function pronounOf(show: VerbShow): string {
  if (show.item.kind !== "ending") return "";
  const list = PERSON_PRONOUNS[show.item.person];
  return list[(show.value % 10) % list.length];
}

export function formOfShow(show: VerbShow): string {
  const verb = verbOf(show);
  if (!verb || show.item.kind !== "ending") return "";
  return verb[tenseOf(show.item.group)][PERSONS.indexOf(show.item.person)];
}

/** Все формы глагола — для проверки «написал другую настоящую форму». */
export function allForms(verb: Verb): string[] {
  return [...verb.es, ...verb.but, ...verb.bus];
}

/** Форма однозначно называет лицо (у myli 2-е и 3-е лицо совпадают). */
export function whoIsUnique(show: VerbShow): boolean {
  const verb = verbOf(show);
  if (!verb || show.item.kind !== "ending") return false;
  const forms = verb[tenseOf(show.item.group)];
  const form = formOfShow(show);
  return forms.filter((f) => f === form).length === 1;
}

export function planVerbSession(
  items: VerbItem[],
  progress: ProgressMap,
  rng: () => number = Math.random,
  limit: number = VERBS_IN_PROGRESS,
): VerbShow[] {
  const shows = planSkillSession({
    items,
    stages: VERB_STAGES,
    progress,
    rng,
    limit,
    reviewModes: ["choice", "typed", "third", "fourth"],
    freshMode: (mode, item) => (item.kind === "ending" && mode === "dictation" ? "who" : mode),
    pickValue: pickVerbValue,
  });
  return shows.map((s) => {
    let mode = s.mode;
    if (mode === "third") mode = s.item.kind === "pronoun" ? "dictation" : "who";
    if (mode === "fourth") mode = s.item.kind === "pronoun" ? "meaning" : "typed";
    // «кто это?» по форме, которая у двух лиц одинакова, — угадайка
    if (mode === "who" && !whoIsUnique({ ...s, mode })) mode = "typed";
    return { ...s, mode };
  });
}

const VERB_RETRY: RetryModes = {
  retryMode: (mode) =>
    mode === "choice" ? "typed" : mode === "meaning" || mode === "intro" ? "choice" : mode,
  fillerModes: ["choice"],
};

export function withVerbRetry(queue: VerbShow[], index: number, show: VerbShow): VerbShow[] {
  return engineWithRetry(queue, index, show, VERB_RETRY);
}

/** Что звучит: местоимение или «местоимение + форма» на знакомстве. */
export function verbAudioText(show: VerbShow): string | null {
  if (show.item.kind === "pronoun") {
    return show.mode === "intro" || show.mode === "dictation" ? show.item.pronoun.lt : null;
  }
  return show.mode === "intro" ? `${pronounOf(show)} ${formOfShow(show)}` : null;
}

function squash(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Местоимение: другое местоимение (jie вместо jos) — ошибка, не опечатка. */
export function checkPronoun(input: string, expected: string): "correct" | "diacritic-warning" | "wrong" {
  const a = squash(input);
  const e = squash(expected);
  if (a === e) return "correct";
  if (PRONOUNS.some((p) => p.lt === a)) return "wrong";
  const strip = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");
  return strip(a) === strip(e) ? "diacritic-warning" : "wrong";
}

export function pronounOptions(
  pronoun: Pronoun,
  side: "lt" | "ru",
  rng: () => number,
): { options: string[]; correct: number } {
  const others = shuffle(
    PRONOUNS.filter((p) => p.code !== pronoun.code),
    rng,
  ).slice(0, 3);
  const options = shuffle([pronoun, ...others], rng).map((p) => p[side]);
  return { options, correct: options.indexOf(pronoun[side]) };
}

/** Варианты формы: тот же глагол в других лицах, при нехватке — в других временах. */
export function verbFormOptions(show: VerbShow, rng: () => number): { options: string[]; correct: number } {
  const verb = verbOf(show)!;
  const right = formOfShow(show);
  const g = show.item.kind === "ending" ? show.item.group : "esa";
  const same = shuffle(verb[tenseOf(g)], rng);
  const rest = shuffle(allForms(verb), rng);
  const wrong = [...new Set([...same, ...rest])].filter((f) => f !== right).slice(0, 3);
  const options = shuffle([right, ...wrong], rng);
  return { options, correct: options.indexOf(right) };
}

export function whoOptions(show: VerbShow): { options: string[]; correct: number } {
  const person = show.item.kind === "ending" ? show.item.person : "1sg";
  return { options: WHO_OPTIONS, correct: PERSONS.indexOf(person) };
}
