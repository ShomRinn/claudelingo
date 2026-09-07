import { describe, expect, it } from "vitest";
import {
  buildDailySession,
  DAILY_FRESH_RESERVE,
  hasClozeExample,
  isGradedItem,
  orderFreshWords,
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
    topic,
    ...over,
  };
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
        ...Array.from({ length: 130 }, (_, i) =>
          word(1000 + i, "Старое", { state: "review", reps: 5 }),
        ),
        ...Array.from({ length: 20 }, (_, i) => word(10 + i, "Семья")),
      ],
      mistakes: [],
      sessionSize: 25,
      coveredKeys: [],
      lessonExercises: [],
      rng: () => 0.5,
    });
    const freshIds = new Set(
      items.flatMap((i) => (i.kind === "word" && i.show.mode ? [i.show.word.id] : [])),
    );
    expect(freshIds.size).toBeGreaterThanOrEqual(DAILY_FRESH_RESERVE);
  });

  it("короткая сессия не жертвует повторами ради новых слов", () => {
    const items = buildDailySession({
      dueWords: [
        ...Array.from({ length: 40 }, (_, i) =>
          word(1000 + i, "Старое", { state: "review", reps: 5 }),
        ),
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

  it("карточка знакомства не входит в счёт «зачтено»", () => {
    const items = buildDailySession({
      dueWords: Array.from({ length: 3 }, (_, i) => word(10 + i, "Семья")),
      mistakes: [],
      sessionSize: 25,
      coveredKeys: [],
      lessonExercises: [],
      rng: () => 0.3,
    });
    const intro = items.filter((i) => i.kind === "word" && i.show.mode === "intro");
    expect(intro.length).toBeGreaterThan(0);
    expect(items.filter(isGradedItem).length).toBe(items.length - intro.length);
  });

  it("каждое новое слово сначала показывают, и только потом спрашивают", () => {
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
