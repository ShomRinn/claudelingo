import { z } from "zod";

export const choiceExerciseSchema = z.object({
  type: z.literal("choice"),
  question: z.string().min(3),
  options: z.array(z.string().min(1)).length(4),
  /** индекс правильного варианта в options */
  correct: z.number().int().min(0).max(3),
});

export const assembleExerciseSchema = z.object({
  type: z.literal("assemble"),
  /** русская фраза-задание */
  ru: z.string().min(3),
  /** основной литовский ответ */
  lt: z.string().min(3),
  /** допустимые альтернативные порядки слов */
  alternatives: z.array(z.string().min(3)).default([]),
});

const exercisesField = z
  .array(z.discriminatedUnion("type", [choiceExerciseSchema, assembleExerciseSchema]))
  .min(6);

function refineExerciseCounts(
  value: { exercises: z.infer<typeof exercisesField> },
  ctx: z.RefinementCtx,
) {
  const choices = value.exercises.filter((e) => e.type === "choice").length;
  const assembles = value.exercises.filter((e) => e.type === "assemble").length;
  if (choices !== 4) {
    ctx.addIssue({
      code: "custom",
      message: `Нужно ровно 4 упражнения type:"choice", получено ${choices}`,
      path: ["exercises"],
    });
  }
  if (assembles !== 2) {
    ctx.addIssue({
      code: "custom",
      message: `Нужно ровно 2 упражнения type:"assemble", получено ${assembles}`,
      path: ["exercises"],
    });
  }
}

/**
 * Мини-проверки понимания внутри теории. Вопрос с вариантами несёт
 * объяснение «почему так»; разделу с набором соответствий положено
 * задание «соедини пары», покрывающее весь набор.
 */
export const choiceCheckSchema = z
  .object({
    type: z.literal("choice"),
    question: z.string().min(5),
    options: z.array(z.string().min(1)).min(3).max(4),
    correct: z.number().int().min(0),
    /** короткое «почему именно так» — показывается после ответа */
    explain: z.string().min(10),
  })
  .superRefine((q, ctx) => {
    if (q.correct >= q.options.length) {
      ctx.addIssue({ code: "custom", message: "correct выходит за границы options" });
    }
    if (new Set(q.options).size !== q.options.length) {
      ctx.addIssue({ code: "custom", message: "варианты ответа должны быть различны" });
    }
  });

export const matchCheckSchema = z
  .object({
    type: z.literal("match"),
    /** подпись задания, например «Соедини русское с литовским» */
    instruction: z.string().min(3),
    pairs: z
      .array(z.object({ left: z.string().min(1), right: z.string().min(1) }))
      .min(3)
      .max(6),
  })
  .superRefine((m, ctx) => {
    const lefts = new Set(m.pairs.map((p) => p.left));
    const rights = new Set(m.pairs.map((p) => p.right));
    if (lefts.size !== m.pairs.length || rights.size !== m.pairs.length) {
      ctx.addIssue({ code: "custom", message: "стороны пар должны быть уникальны" });
    }
  });

export const checkItemSchema = z.discriminatedUnion("type", [
  choiceCheckSchema,
  matchCheckSchema,
]);

export const theorySectionSchema = z.object({
  /** один смысловой блок объяснения (markdown: заголовок, абзацы, таблица) */
  text: z.string().min(60),
  /** 1–3 мини-проверки после блока */
  checks: z.array(checkItemSchema).max(3).default([]),
});

export type ChoiceCheck = z.infer<typeof choiceCheckSchema>;
export type MatchCheck = z.infer<typeof matchCheckSchema>;
export type CheckItem = z.infer<typeof checkItemSchema>;
export type TheorySection = z.infer<typeof theorySectionSchema> & {
  /** одиночный вопрос старого формата (уроки первой волны) */
  check?: { question: string; options: string[]; correct: number; explain?: string };
};

export const lessonContentSchema = z
  .object({
    /** теория по разделам с мини-проверками между объяснениями */
    theory: z.array(theorySectionSchema).min(5).max(10),
    vocab: z
      .array(
        z.object({
          lt: z.string().min(1),
          ru: z.string().min(1),
          example: z.string().min(3),
        }),
      )
      .min(6)
      .max(8),
    exercises: exercisesField,
  })
  .superRefine(refineExerciseCounts)
  .superRefine((lesson, ctx) => {
    const withChecks = lesson.theory.filter((s) => s.checks.length > 0).length;
    if (withChecks < Math.max(2, lesson.theory.length - 2)) {
      ctx.addIssue({
        code: "custom",
        message: `почти у каждого раздела theory должны быть checks: разделов ${lesson.theory.length}, с проверками ${withChecks}`,
        path: ["theory"],
      });
    }
  });

/** Ответ refresh-генерации: только новый набор упражнений. */
export const exercisesOnlySchema = z
  .object({ exercises: exercisesField })
  .superRefine(refineExerciseCounts);

/**
 * Урок в БД: новые уроки несут theory (+ производный grammar для обратной
 * совместимости), старые — только grammar-строку.
 */
export type LessonContent = Omit<z.infer<typeof lessonContentSchema>, "theory"> & {
  theory?: TheorySection[];
  grammar?: string;
};

export type LessonChapter = {
  title: string;
  grammar: string[];
  vocab_theme: string | null;
};

/** Дедупликация лемм без учёта регистра: отфильтровать уже существующие. */
export function filterNewLemmas<T extends { lt: string }>(
  vocab: T[],
  existingLemmas: string[],
): T[] {
  const existing = new Set(existingLemmas.map((l) => l.trim().toLowerCase()));
  const seen = new Set<string>();
  return vocab.filter((v) => {
    const key = v.lt.trim().toLowerCase();
    if (existing.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type ValidationResult = { ok: boolean; errors: string[] };

export const validatorResponseSchema = z.object({
  ok: z.boolean(),
  errors: z.array(z.string()).default([]),
});

/**
 * Цикл «генерация → проверка → регенерация с перечнем ошибок».
 * Максимум maxRegenerations перегенераций; если ошибки не ушли или валидатор
 * недоступен — урок отдаётся с validated=false (см. architecture.md).
 */
export async function runLessonPipeline<T>(opts: {
  generate: (validationErrors?: string[]) => Promise<T>;
  validate: (lesson: T) => Promise<ValidationResult>;
  maxRegenerations?: number;
}): Promise<{ lesson: T; validated: boolean; regenerations: number }> {
  const max = opts.maxRegenerations ?? 2;
  let lesson = await opts.generate();
  let regenerations = 0;
  for (;;) {
    let result: ValidationResult;
    try {
      result = await opts.validate(lesson);
    } catch {
      return { lesson, validated: false, regenerations };
    }
    if (result.ok) return { lesson, validated: true, regenerations };
    if (regenerations >= max) return { lesson, validated: false, regenerations };
    regenerations++;
    lesson = await opts.generate(result.errors);
  }
}

export function buildValidatorSystemPrompt(): string {
  return [
    "Ты — корректор литовского языка. Тебе дают JSON урока литовского для русскоговорящих.",
    "Проверь литовский текст (слова vocab, примеры, литовские фразы в упражнениях и теории): грамматика, орфография, диакритика (ą ę į ų ū č š ž ė).",
    "Если в JSON есть теория (поле grammar или theory), проверь ещё СООТВЕТСТВИЕ упражнений теории: упражнение, использующее время, падеж или конструкцию, которых нет ни в теории, ни в списке пройденных тем (поле priorTopics, если есть), — это ошибка («упражнение про X: конструкция Y не введена»).",
    "В theory у разделов бывают мини-проверки checks: для choice убедись, что options[correct] — действительно верный ответ на question по тексту СВОЕГО раздела и что explain не противоречит теории; для match — что каждая пара left–right является верным соответствием. Неверный correct или неверная пара — ошибка.",
    "Русский текст, методику и стилистику НЕ оценивай. Мелкие вкусовые замечания не считай ошибками.",
    'Верни строго один JSON-объект без markdown: {"ok": true} — если всё корректно, или {"ok": false, "errors": ["конкретная ошибка и как правильно", ...]} — если есть настоящие ошибки.',
  ].join("\n");
}

export function buildRefreshSystemPrompt(): string {
  return [
    "Ты — преподаватель литовского языка для взрослого русскоговорящего ученика.",
    "Глава уже пройдена; составь СВЕЖИЙ набор упражнений для повторения по той же теме и той же лексике.",
    'Верни СТРОГО один JSON-объект без markdown: {"exercises": [...]}.',
    'В списке РОВНО 4 упражнения {"type":"choice","question":"...","options":[4 варианта],"correct":индекс} и РОВНО 2 упражнения {"type":"assemble","ru":"русская фраза","lt":"литовский перевод","alternatives":["допустимые перестановки слов"]}.',
    "",
    "Правила:",
    "- НЕ повторяй прежние упражнения: другие формулировки, другие примеры, другие фразы.",
    "- Формулировки вопросов и заданий — по-русски (ученик — новичок).",
    "- Опирайся на слова урока и тему; примеры бытовые, контекст Вильнюса.",
    "- Дистракторы в choice — правдоподобные ошибки русскоговорящих.",
    "- СТРОГО ПО ПРОЙДЕННОМУ: только грамматика темы урока и пройденных ранее тем (список в задании); не вводившиеся времена, падежи и конструкции запрещены.",
    "- Лексика: слова урока, лексика пройденных глав и служебный минимум; новых слов не вводить.",
    "- Литовский — грамматически корректный, с обязательной диакритикой.",
    "- НЕ ставь учебные знаки ударения (teñ, knygà) — только стандартная орфография (ten, knyga).",
  ].join("\n");
}

export function buildRefreshUserPrompt(args: {
  chapter: LessonChapter;
  vocab: { lt: string; ru: string }[];
  oldExercises: { question?: string; ru?: string }[];
  priorTopics?: string[];
}): string {
  const old = args.oldExercises
    .map((e) => e.question ?? e.ru)
    .filter(Boolean)
    .join("; ");
  return [
    `Тема урока: «${args.chapter.title}»`,
    args.chapter.grammar.length > 0 ? `Грамматика: ${args.chapter.grammar.join("; ")}` : null,
    `Слова урока: ${args.vocab.map((v) => `${v.lt} (${v.ru})`).join(", ")}`,
    args.priorTopics && args.priorTopics.length > 0
      ? `Пройденные ранее темы (эту грамматику использовать МОЖНО): ${args.priorTopics.join("; ")}`
      : "Это самое начало курса: ученик не знает НИЧЕГО, кроме материала этого урока.",
    `Прежние упражнения (их НЕ повторять): ${old}`,
    "Составь новый набор упражнений.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildLessonSystemPrompt(): string {
  return [
    "Ты — терпеливый преподаватель литовского языка для взрослого русскоговорящего новичка. Он НЕ лингвист: объясняй, как объяснял бы умному другу за чашкой кофе.",
    "Составь ПОДРОБНЫЙ урок по заданной теме и верни СТРОГО один JSON-объект без markdown-заборов:",
    '{"theory": [{"text": "раздел (markdown)", "checks": [...]}, ...], "vocab": [...], "exercises": [...]}',
    "",
    "theory — теория по разделам, 6–9 разделов:",
    "- Каждый раздел раскрывает одну маленькую вещь: заголовок ### и 1–3 коротких абзаца (до 2–3 предложений) и/или таблица/список. Иди от простого к сложному, не спеши, разжёвывай. Каждый литовский пример — сразу с русским переводом.",
    "- Заголовок раздела — содержательный и живой, о СУТИ («Он или она?», «Почему kavinėje, а не kavinė»). НИКАКОЙ нумерации и слов «Шаг», «Часть», «Раздел», «Урок N» в заголовках.",
    "- ЗАПРЕЩЕНЫ лингвистические термины: «дифтонг», «парадигма», «морфология», «флексия», «аффикс», «лексема», «ассимиляция», «редукция», «палатализация» и подобные. Говори по-человечески: не «дифтонги», а «сочетания двух гласных, которые читаются слитно (ai, au, ei…)». Литовское название падежа использовать можно, но всегда с русским вопросом рядом: «kilmininkas (кого? чего?)».",
    "- Объясняй с опорой на русский язык: сравнивай с тем, как это устроено по-русски, подчёркивай отличия.",
    "- Всё, что похоже на соответствие или набор форм — «буква → звук», «по-русски → по-литовски», окончания — оформляй markdown-ТАБЛИЦЕЙ до 6 строк (чтобы влезала в экран телефона). В уроке обычно 2–4 таблицы.",
    "- Советы, мнемоники и ловушки — цитатой: строка, начинающаяся с «> 💡» или «> ⚠️». Ключевые литовские формы — **жирным**.",
    "- checks — 1–3 мини-проверки ПОНИМАНИЯ сразу после раздела, строго о том, что объяснено В ЭТОМ разделе. Два вида:",
    '  · {"type":"choice","question":"...","options":[3–4 варианта],"correct":индекс,"explain":"1–2 предложения, ПОЧЕМУ верный ответ такой"} — explain обязателен: ученик должен понять причину, а не просто увидеть подсветку.',
    '  · {"type":"match","instruction":"Соедини …","pairs":[{"left":"русское/вопрос","right":"литовское"}, 3–6 пар]} — используй ВСЕГДА, когда раздел вводит набор соответствий (таблица местоимений, форм глагола, «буква → звук»): пусть ученик соединит ВЕСЬ набор, а не один элемент из него.',
    "  Если раздел — правило с несколькими формами, дай 2–3 choice-вопроса на РАЗНЫЕ формы, а не один. Совсем без checks можно оставить максимум два раздела (например, вводный).",
    "",
    "Остальные поля:",
    '- vocab: 6–8 слов по теме: {"lt": "слово", "ru": "перевод", "example": "литовский пример — русский перевод"}. Поле lt — строго словарная форма: существительные — vardininkas ед.ч., глаголы — инфинитив, прилагательные — м.р. ед.ч.',
    '- exercises: РОВНО 4 упражнения {"type":"choice","question":"...","options":[4 варианта],"correct":индекс} и РОВНО 2 упражнения {"type":"assemble","ru":"русская фраза","lt":"литовский перевод","alternatives":["допустимые перестановки слов, если есть"]}.',
    "",
    "Правила контента:",
    "- Все примеры и упражнения ОРИГИНАЛЬНЫЕ, бытовые, с контекстом Вильнюса (улицы, кафе, Нерис, троллейбусы, Сянаместис и т.п.). Ничего не цитируй из учебников.",
    "- В choice-упражнениях дистракторы правдоподобные (частые ошибки русскоговорящих).",
    "- В assemble фраза 3–7 слов, лексика — из vocab этого урока или базовая.",
    "- УПРАЖНЕНИЯ СТРОГО ПО МАТЕРИАЛУ: перед сдачей проверь каждое упражнение — оно опирается только на слова vocab и правила, объяснённые в theory ЭТОГО урока или в пройденных темах (список в задании). Если прошедшее время, будущее время, множественное число или какой-то падеж ещё не вводились — таких форм в упражнениях быть НЕ ДОЛЖНО.",
    "- Лексика упражнений: слова vocab этого урока, лексика пройденных глав и служебный минимум (aš, tu, jis, ji, yra, ir, o, ne, taip, čia, labas). Не вводи в упражнения новые слова, которых нет в vocab.",
    "- Литовский — только грамматически корректный, с обязательной диакритикой.",
    "- НЕ ставь учебные знаки ударения (teñ, knygà, kadà) — на письме литовский их не обозначает; пиши стандартной орфографией (ten, knyga, kada). Диакритика букв (ą ę į ų ū č š ž ė) — обязательна, это не ударения.",
  ].join("\n");
}

export function buildLessonUserPrompt(
  chapter: LessonChapter,
  priorTopics: string[] = [],
): string {
  return [
    `Тема урока: «${chapter.title}»`,
    chapter.grammar.length > 0 ? `Грамматика: ${chapter.grammar.join("; ")}` : null,
    chapter.vocab_theme ? `Лексическое поле: ${chapter.vocab_theme}` : null,
    priorTopics.length > 0
      ? `Пройденные ранее темы (эту грамматику использовать МОЖНО): ${priorTopics.join("; ")}`
      : "Это самое начало курса: ученик не знает НИЧЕГО, кроме материала этого урока.",
    "Составь урок.",
  ]
    .filter(Boolean)
    .join("\n");
}
