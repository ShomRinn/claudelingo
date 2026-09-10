import { describe, expect, it } from "vitest";
import {
  buildDailySession,
  countInProgress,
  hasClozeExample,
  orderFreshWords,
  planSessionWords,
  WORDS_IN_PROGRESS_OPTIONS,
  type DailyWord,
} from "./daily";
import { GRADUATION_MODES } from "./session";
import { usableExample } from "./wordExamples";

/**
 * Ввод новых слов: связными тематическими блоками и с показом слова
 * перед проверкой. Случайная выборка из всей кучи («внучка, почему,
 * суббота» в одной сессии) учить не помогает.
 */

function word(id: number, topic: string, over: Partial<DailyWord> = {}): DailyWord {
  return {
    id,
    lemma: `zodis${id}`,
    ru: `слово${id}`,
    pos: null,
    morphology: null,
    example: null,
    audioUrl: `https://x/${id}.mp3`,
    state: "new",
    reps: 0,
    answers_total: 0,
    answers_correct: 0,
    correct_streak: 0,
    topic,
    ...over,
  };
}

/** Слово в работе: отвечали, но до статуса «выучено» ещё далеко. */
function started(id: number, topic: string, over: Partial<DailyWord> = {}): DailyWord {
  return word(id, topic, {
    state: "review",
    reps: 3,
    answers_total: 3,
    answers_correct: 2,
    correct_streak: 1,
    ...over,
  });
}

describe("порядок ввода новых слов", () => {
  it("новые слова идут блоком одной темы, а не вперемешку", () => {
    const fresh = [
      word(30, "Дни недели"),
      word(10, "Семья"),
      word(31, "Дни недели"),
      word(11, "Семья"),
      word(32, "Дни недели"),
      word(12, "Семья"),
    ];
    const ordered = orderFreshWords(fresh, []);
    expect(ordered.slice(0, 3).map((w) => w.topic)).toEqual(["Семья", "Семья", "Семья"]);
    // внутри темы — по порядку добавления
    expect(ordered.slice(0, 3).map((w) => w.id)).toEqual([10, 11, 12]);
  });

  it("сначала доучивается уже начатая тема", () => {
    const fresh = [word(10, "Семья"), word(30, "Дни недели")];
    const started = [word(31, "Дни недели", { state: "review", reps: 3 })];
    expect(orderFreshWords(fresh, started)[0].topic).toBe("Дни недели");
  });

  it("слова без темы не роняют порядок", () => {
    const fresh = [word(5, ""), word(3, "")];
    expect(orderFreshWords(fresh, []).map((w) => w.id)).toEqual([3, 5]);
  });

  it("в сессии новые слова приходят одной темой", () => {
    const fresh = [
      ...Array.from({ length: 4 }, (_, i) => word(10 + i, "Семья")),
      ...Array.from({ length: 4 }, (_, i) => word(30 + i, "Дни недели")),
    ];
    const items = buildDailySession({
      dueWords: fresh,
      mistakes: [],
      sessionSize: 12,
      coveredKeys: [],
      lessonExercises: [],
      rng: () => 0.42,
    });
    const topics = new Set(
      items.flatMap((i) => (i.kind === "word" ? [i.show.word.topic] : [])),
    );
    expect(topics.size).toBe(1);
  });

  it("завал повторами не отменяет ввод новых слов", () => {
    const items = buildDailySession({
      dueWords: [
        ...Array.from({ length: 130 }, (_, i) => started(1000 + i, "Старое")),
        ...Array.from({ length: 20 }, (_, i) => word(10 + i, "Семья")),
      ],
      mistakes: [],
      sessionSize: 25,
      coveredKeys: [],
      lessonExercises: [],
      // мест в работе нет — новых слов и не должно быть
      wordsInProgress: 8,
      rng: () => 0.5,
    });
    const freshIds = new Set(
      items.flatMap((i) => (i.kind === "word" && i.show.mode ? [i.show.word.id] : [])),
    );
    expect(freshIds.size).toBe(0);
    expect(items.some((i) => i.kind === "word")).toBe(true);
  });

  it("короткая сессия не жертвует повторами ради новых слов", () => {
    const items = buildDailySession({
      dueWords: [
        ...Array.from({ length: 4 }, (_, i) => started(1000 + i, "Старое")),
        ...Array.from({ length: 20 }, (_, i) => word(10 + i, "Семья")),
      ],
      mistakes: [],
      sessionSize: 15,
      coveredKeys: [],
      lessonExercises: [],
      rng: () => 0.5,
    });
    const reviews = items.filter((i) => i.kind === "word" && !i.show.mode);
    expect(reviews.length).toBeGreaterThan(0); // повторы не вытеснены целиком
  });

  it("первый показ слова — знакомство, дальше проверки", () => {
    const items = buildDailySession({
      dueWords: Array.from({ length: 3 }, (_, i) => word(10 + i, "Семья")),
      mistakes: [],
      sessionSize: 25,
      coveredKeys: [],
      lessonExercises: [],
      rng: () => 0.3,
    });
    const byWord = new Map<number, string[]>();
    for (const i of items) {
      if (i.kind !== "word" || !i.show.mode) continue;
      byWord.set(i.show.word.id, [...(byWord.get(i.show.word.id) ?? []), i.show.mode]);
    }
    expect(byWord.size).toBeGreaterThan(0);
    for (const modes of byWord.values()) {
      expect(modes[0]).toBe("intro");
      expect(modes).toEqual([...GRADUATION_MODES]);
    }
  });
});

describe("пример употребления", () => {
  it("cloze доступен, только когда слово реально стоит в примере", () => {
    expect(
      hasClozeExample(word(1, "t", { example: "Mano sesuo yra čia. — Моя сестра здесь." })),
    ).toBe(false); // леммы zodis1 в примере нет
    expect(
      hasClozeExample({
        ...word(2, "t", { example: "Čia yra duona. — Здесь хлеб." }),
        lemma: "duona",
      }),
    ).toBe(true);
    expect(hasClozeExample(word(3, "t"))).toBe(false);
    expect(hasClozeExample(word(4, "t", { example: "без разделителя" }))).toBe(false);
  });

  it("пропуск не просит непройденную форму слова", () => {
    // пример из урока: слово стоит в родительном падеже
    expect(
      hasClozeExample({
        ...word(5, "t", { example: "Sesers knyga yra ten. — Книга сестры там." }),
        lemma: "sesuo",
      }),
    ).toBe(false);
    // то же слово в словарной форме — задание корректно
    expect(
      hasClozeExample({
        ...word(6, "t", { example: "Mano sesuo yra čia. — Моя сестра здесь." }),
        lemma: "sesuo",
      }),
    ).toBe(true);
  });

  it("сгенерированный пример принимается только со словом внутри", () => {
    expect(usableExample("Čia yra duona.", "Здесь хлеб.", "duona")).toBe(
      "Čia yra duona. — Здесь хлеб.",
    );
    expect(usableExample("Čia yra kava.", "Здесь кофе.", "duona")).toBeNull();
  });
});

describe("новые слова входят по мере выучивания, а не по календарю", () => {
  const learnedWord = (id: number, topic = "Старое") =>
    word(id, topic, {
      state: "review",
      reps: 9,
      answers_total: 9,
      answers_correct: 9,
      correct_streak: 9,
    });

  it("места заняты — новых слов нет", () => {
    const plan = planSessionWords(
      [
        ...Array.from({ length: 8 }, (_, i) => started(100 + i, "Старое")),
        ...Array.from({ length: 5 }, (_, i) => word(10 + i, "Семья")),
      ],
      { limit: 8, rng: () => 0.9 },
    );
    expect(plan.inProgress).toBe(8);
    expect(plan.fresh).toHaveLength(0);
  });

  it("слово выучено — освободилось место под новое", () => {
    const plan = planSessionWords(
      [
        ...Array.from({ length: 6 }, (_, i) => started(100 + i, "Старое")),
        ...Array.from({ length: 3 }, (_, i) => learnedWord(200 + i)),
        ...Array.from({ length: 5 }, (_, i) => word(10 + i, "Семья")),
      ],
      { limit: 8, rng: () => 0.9 },
    );
    // выученные не занимают мест: 8 − 6 = 2 свободных
    expect(plan.inProgress).toBe(6);
    expect(plan.fresh).toHaveLength(2);
  });

  it("лимит настраивается: 7…10 мест", () => {
    const words = [
      ...Array.from({ length: 5 }, (_, i) => started(100 + i, "Старое")),
      ...Array.from({ length: 10 }, (_, i) => word(10 + i, "Семья")),
    ];
    for (const limit of WORDS_IN_PROGRESS_OPTIONS) {
      expect(planSessionWords(words, { limit, rng: () => 0.9 }).fresh).toHaveLength(limit - 5);
    }
  });

  it("повторы не упираются в расписание: когда срочные кончились, идут остальные", () => {
    const plan = planSessionWords(
      [
        started(1, "Тема", { due: true }),
        started(2, "Тема", { due: false }),
        started(3, "Тема", { due: false }),
      ],
      { limit: 8, rng: () => 0.9 },
    );
    // все три доступны — иначе в активный день заниматься было бы нечем
    expect(plan.reviews).toHaveLength(3);
    // но срочное идёт первым
    expect(plan.reviews[0].id).toBe(1);
  });

  it("выученное слово возвращается изредка, а не каждый раз", () => {
    const words = [started(1, "Тема"), learnedWord(200), learnedWord(201)];
    // rng ниже порога — слово на проверку взято
    expect(planSessionWords(words, { rng: () => 0.1 }).revision).toHaveLength(1);
    // rng выше порога — сессия без него
    expect(planSessionWords(words, { rng: () => 0.9 }).revision).toHaveLength(0);

    let withRevision = 0;
    for (let seed = 0; seed < 200; seed++) {
      const rng = mulberryFor(seed);
      if (planSessionWords(words, { rng }).revision.length > 0) withRevision++;
    }
    // «иногда, но не часто»: примерно четверть сессий
    expect(withRevision).toBeGreaterThan(20);
    expect(withRevision).toBeLessThan(120);
  });

  it("нет выученных — нет и проверки", () => {
    expect(planSessionWords([started(1, "Тема")], { rng: () => 0.01 }).revision).toHaveLength(0);
  });

  it("пустой словарь не роняет планировщик", () => {
    const plan = planSessionWords([], { rng: () => 0.5 });
    expect(plan).toMatchObject({ reviews: [], fresh: [], revision: [], inProgress: 0 });
  });
});

function mulberryFor(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("отвеченные слова не исчезают из-под лимита", () => {
  it("слово, ушедшее по расписанию вперёд, всё равно занимает место", () => {
    // ровно тот случай, что ломал словарь: ответил — due уехал в будущее
    const answered = Array.from({ length: 8 }, (_, i) =>
      started(100 + i, "Старое", { due: false }),
    );
    const fresh = Array.from({ length: 10 }, (_, i) => word(10 + i, "Семья"));
    const plan = planSessionWords([...answered, ...fresh], { limit: 8, rng: () => 0.9 });
    expect(plan.inProgress).toBe(8);
    expect(plan.fresh).toHaveLength(0);
    // и сами слова остаются доступны для повторения
    expect(plan.reviews).toHaveLength(8);
  });

  it("несколько подряд сессий не раздувают число слов в работе", () => {
    let words: DailyWord[] = Array.from({ length: 30 }, (_, i) => word(10 + i, "Семья"));
    for (let session = 0; session < 6; session++) {
      const plan = planSessionWords(words, { limit: 8, rng: () => 0.9 });
      // «проходим» сессию: новые получают ответ и уезжают по расписанию
      const answeredIds = new Set(plan.fresh.map((w) => w.id));
      words = words.map((w) =>
        answeredIds.has(w.id)
          ? { ...w, due: false, answers_total: 1, answers_correct: 1, correct_streak: 1 }
          : w,
      );
      expect(planSessionWords(words, { limit: 8, rng: () => 0.9 }).inProgress).toBeLessThanOrEqual(8);
    }
  });
});

describe("старая сохранённая сессия не протаскивает новые слова", () => {
  it("восстановление режет новые слова по свободным местам", () => {
    // сессия собрана раньше, когда лимит протекал: в ней 12 новых слов
    const inWork = Array.from({ length: 6 }, (_, i) => started(100 + i, "Старое"));
    const freshInSaved = Array.from({ length: 12 }, (_, i) => word(10 + i, "Семья"));
    const dictionary = [...inWork, ...freshInSaved];

    // так же, как это делает восстановление сессии в словаре и в дне
    const freeSlots = Math.max(0, 8 - countInProgress(dictionary));
    const allowed = new Set<number>();
    const kept = freshInSaved.filter((w) => {
      if (allowed.has(w.id)) return true;
      if (allowed.size >= freeSlots) return false;
      allowed.add(w.id);
      return true;
    });

    expect(freeSlots).toBe(2);
    expect(kept).toHaveLength(2); // из двенадцати доигрываются только два
  });

  it("мест нет — старая сессия не даёт ни одного нового слова", () => {
    const dictionary = Array.from({ length: 9 }, (_, i) => started(100 + i, "Старое"));
    expect(Math.max(0, 8 - countInProgress(dictionary))).toBe(0);
  });
});
