/**
 * Профили изучаемых языков: всё языкоспецифичное для промптов генерации
 * (диакритика, словарная форма, бытовой контекст, служебный минимум) и
 * озвучки — в одном месте. Внутренний формат урока не меняется: поле
 * "lt" всегда означает «слово на изучаемом языке», "ru" — «перевод на
 * язык объяснений».
 */

export type TeachingLang = "ru" | "en";

export type LangProfile = {
  code: string;
  /** «литовский язык» → родительный для шаблонов («преподаватель X языка») */
  nameRu: string;
  nameRuGen: string;
  nameEn: string;
  /** обязательная диакритика/спецбуквы; пустая строка — нет */
  diacritics: string;
  /** бытовой контекст примеров */
  contextRu: string;
  /** служебный минимум для упражнений */
  serviceWords: string;
  /** правила словарной формы для vocab */
  lemmaNoteRu: string;
  /** дополнительные языкоспецифичные заметки генератору (или null) */
  extraNoteRu: string | null;
  /** есть литовская падежная морфология (формы/окончания/дриллы) */
  hasMorphology: boolean;
  /** голос ElevenLabs; null — используем дефолтный из env */
  ttsVoiceId: string | null;
};

export const LANGS: Record<string, LangProfile> = {
  lt: {
    code: "lt",
    nameRu: "литовский",
    nameRuGen: "литовского",
    nameEn: "Lithuanian",
    diacritics: "ą ę į ų ū č š ž ė",
    contextRu: "Вильнюса (улицы, кафе, Нерис, троллейбусы, Сянаместис и т.п.)",
    serviceWords: "aš, tu, jis, ji, yra, ir, o, ne, taip, čia, labas",
    lemmaNoteRu:
      "существительные — vardininkas ед.ч., глаголы — инфинитив, прилагательные — м.р. ед.ч.",
    extraNoteRu:
      "НЕ ставь учебные знаки ударения (teñ, knygà, kadà) — на письме литовский их не обозначает; пиши стандартной орфографией (ten, knyga, kada). Диакритика букв (ą ę į ų ū č š ž ė) — обязательна, это не ударения.",
    hasMorphology: true,
    ttsVoiceId: null,
  },
  es: {
    code: "es",
    nameRu: "испанский",
    nameRuGen: "испанского",
    nameEn: "Spanish",
    diacritics: "á é í ó ú ü ñ ¿ ¡",
    contextRu: "Мадрида и Барселоны (улицы, кафе, метро, Рамбла, чуррос и т.п.)",
    serviceWords: "yo, tú, él, ella, es, y, o, no, sí, aquí, hola",
    lemmaNoteRu:
      "существительные — ед.ч. без артикля (род укажи в переводе, если неочевиден), глаголы — инфинитив, прилагательные — м.р. ед.ч.",
    extraNoteRu:
      "Знаки ударения (á é í ó ú), ñ, ü и перевёрнутые ¿ ¡ — обязательны там, где того требует орфография.",
    hasMorphology: false,
    ttsVoiceId: null, // заполняется голосом из ElevenLabs (config)
  },
  en: {
    code: "en",
    nameRu: "английский",
    nameRuGen: "английского",
    nameEn: "English",
    diacritics: "",
    contextRu: "Лондона (улицы, пабы, метро, Темза и т.п.)",
    serviceWords: "I, you, he, she, is, and, or, no, yes, here, hello",
    lemmaNoteRu: "существительные — ед.ч., глаголы — инфинитив без to",
    extraNoteRu: null,
    hasMorphology: false,
    ttsVoiceId: null,
  },
  de: {
    code: "de",
    nameRu: "немецкий",
    nameRuGen: "немецкого",
    nameEn: "German",
    diacritics: "ä ö ü ß",
    contextRu: "Берлина (улицы, кафе, U-Bahn, Шпрее и т.п.)",
    serviceWords: "ich, du, er, sie, ist, und, oder, nein, ja, hier, hallo",
    lemmaNoteRu:
      "существительные — ед.ч. с артиклем (der/die/das), глаголы — инфинитив, прилагательные — базовая форма",
    extraNoteRu: "Умляуты (ä ö ü) и ß — обязательны; существительные с большой буквы.",
    hasMorphology: false,
    ttsVoiceId: null,
  },
  fr: {
    code: "fr",
    nameRu: "французский",
    nameRuGen: "французского",
    nameEn: "French",
    diacritics: "é è ê ë à â ç î ï ô û ù œ",
    contextRu: "Парижа (улицы, кафе, метро, Сена, круассаны и т.п.)",
    serviceWords: "je, tu, il, elle, est, et, ou, non, oui, ici, bonjour",
    lemmaNoteRu:
      "существительные — ед.ч. без артикля (род укажи в переводе), глаголы — инфинитив",
    extraNoteRu: "Диакритика (é è ê ç …) — обязательна.",
    hasMorphology: false,
    ttsVoiceId: null,
  },
};

export function langProfile(code: string | null | undefined): LangProfile {
  return LANGS[code ?? "lt"] ?? LANGS.lt;
}

/** Языки, доступные при создании проекта (порядок — как в селекте). */
export const PROJECT_LANGS = ["lt", "es", "en", "de", "fr"] as const;
