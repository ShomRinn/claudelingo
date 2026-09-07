import { describe, expect, it } from "vitest";
import {
  advanceSession,
  createSession,
  currentItem,
  isDone,
  remainingCount,
  REQUEUE_GAP,
  buildGraduatedQueue,
  GRADUATION_GAPS,
  GRADUATION_MODES,
  NEW_WORDS_PER_SESSION,
  SHOWS_PER_NEW_WORD,
} from "./session";

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));

describe("session queue — relearning steps", () => {
  it("again возвращает карточку через ~10 позиций, ничего не теряя", () => {
    const s0 = createSession(items(15));
    const s1 = advanceSession(s0, "again");
    expect(remainingCount(s1)).toBe(15);
    expect(s1.queue[REQUEUE_GAP].id).toBe(1);
    expect(s1.queue.slice(0, REQUEUE_GAP).map((x) => x.id)).toEqual(
      [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    );
    expect(s1.relearningIds).toEqual([1]);
  });

  it("в короткой очереди again ставит карточку в конец", () => {
    const s1 = advanceSession(createSession(items(3)), "again");
    expect(s1.queue.map((x) => x.id)).toEqual([2, 3, 1]);
  });

  it("good после again выпускает карточку из сессии", () => {
    let s = advanceSession(createSession(items(2)), "again"); // [2, 1], relearning: [1]
    s = advanceSession(s, "good"); // 2 ушла
    expect(currentItem(s)?.id).toBe(1);
    s = advanceSession(s, "good"); // 1 отработана
    expect(isDone(s)).toBe(true);
    expect(s.relearningIds).toEqual([]);
  });

  it("hard не выпускает проваленную карточку, но выпускает обычную", () => {
    let s = advanceSession(createSession(items(2)), "again"); // [2, 1]
    s = advanceSession(s, "hard"); // 2 обычная — ушла
    expect(s.queue.map((x) => x.id)).toEqual([1]);
    s = advanceSession(s, "hard"); // 1 в relearning — вернулась
    expect(s.queue.map((x) => x.id)).toEqual([1]);
    expect(s.relearningIds).toEqual([1]);
    s = advanceSession(s, "easy");
    expect(isDone(s)).toBe(true);
  });

  it("повторный again не дублирует карточку и не плодит relearning-записи", () => {
    let s = advanceSession(createSession(items(1)), "again");
    s = advanceSession(s, "again");
    expect(s.queue.map((x) => x.id)).toEqual([1]);
    expect(s.relearningIds).toEqual([1]);
  });

  it("порядок остальных карточек не ломается", () => {
    let s = createSession(items(5));
    s = advanceSession(s, "good"); // 1 ушла
    s = advanceSession(s, "again"); // 2 в конец: [3,4,5,2]
    expect(s.queue.map((x) => x.id)).toEqual([3, 4, 5, 2]);
  });

  it("advance на пустой сессии — no-op", () => {
    const s = createSession(items(0));
    expect(advanceSession(s, "good")).toEqual(s);
    expect(currentItem(s)).toBeNull();
  });
});

describe("buildGraduatedQueue (шаг 50)", () => {
  const word = (id: number) => ({ id, lemma: `w${id}` });

  it("новое слово идёт серией показов с нарастающими зазорами и разными режимами", () => {
    const reviews = Array.from({ length: 60 }, (_, i) => word(100 + i));
    const queue = buildGraduatedQueue(reviews, [word(1)]);
    const shows = queue
      .map((s, i) => ({ ...s, index: i }))
      .filter((s) => s.word.id === 1);
    expect(shows).toHaveLength(SHOWS_PER_NEW_WORD);
    // первым идёт знакомство: слово сначала показывают, потом спрашивают
    expect(shows.map((s) => s.mode)).toEqual([...GRADUATION_MODES]);
    expect(shows[0].mode).toBe("intro");
    const gaps = shows.slice(1).map((s, i) => s.index - shows[i].index);
    gaps.forEach((gap, i) => expect(gap).toBe(GRADUATION_GAPS[i] + 1));
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThan(gaps[i - 1]);
    expect(shows.map((s) => s.final)).toEqual(
      GRADUATION_MODES.map((_, i) => i === SHOWS_PER_NEW_WORD - 1),
    );
    // id показов уникальны
    expect(new Set(queue.map((s) => s.id)).size).toBe(queue.length);
  });

  it("несколько новых слов не слипаются: первые показы распределены", () => {
    const reviews = Array.from({ length: 30 }, (_, i) => word(100 + i));
    const queue = buildGraduatedQueue(reviews, [word(1), word(2), word(3)]);
    const first = (id: number) => queue.findIndex((s) => s.word.id === id && s.stage === 0);
    expect(first(1)).toBeLessThan(first(2));
    expect(first(2)).toBeLessThan(first(3));
    // каждому слову — полная серия показов
    for (const id of [1, 2, 3]) {
      expect(queue.filter((s) => s.word.id === id)).toHaveLength(SHOWS_PER_NEW_WORD);
    }
  });

  it("без повторов показы разных новых слов чередуются", () => {
    // свежая колода: карточек на повторение нет вовсе
    const queue = buildGraduatedQueue([], [word(1), word(2), word(3)]);
    // подряд одно и то же слово четыре раза — это «нажимаю дальше,
    // а слово не меняется»: между показами должно вклиниваться другое
    let sameInARow = 1;
    let worst = 1;
    for (let i = 1; i < queue.length; i++) {
      sameInARow = queue[i].word.id === queue[i - 1].word.id ? sameInARow + 1 : 1;
      worst = Math.max(worst, sameInARow);
    }
    expect(worst).toBeLessThanOrEqual(2);
    // и первым всё равно идёт знакомство с первым словом
    expect(queue[0].mode).toBe("intro");
    expect(queue[0].word.id).toBe(1);
    // все показы на месте
    expect(queue).toHaveLength(3 * SHOWS_PER_NEW_WORD);
  });

  it("повторы заполняют промежутки между показами, а не вытесняются", () => {
    const reviews = Array.from({ length: 5 }, (_, i) => word(100 + i));
    const queue = buildGraduatedQueue(reviews, [word(1)]);
    expect(queue.filter((s) => s.mode === null)).toHaveLength(5);
    expect(queue.filter((s) => s.mode !== null)).toHaveLength(SHOWS_PER_NEW_WORD);
  });

  it("короткая очередь: показы клампятся в конец, но все присутствуют", () => {
    const queue = buildGraduatedQueue([], [word(1)]);
    expect(queue).toHaveLength(SHOWS_PER_NEW_WORD);
    expect(queue.map((s) => s.mode)).toEqual([...GRADUATION_MODES]);
    // обычные показы совместимы с advanceSession
    const session = createSession(queue);
    expect(currentItem(session)!.mode).toBe("intro");
  });
});

describe("порция новых слов (шаг 51)", () => {
  const word = (id: number) => ({ id, lemma: `w${id}` });

  it("новых слов в сессии не больше NEW_WORDS_PER_SESSION", () => {
    const fresh = Array.from({ length: 40 }, (_, i) => word(i + 1));
    const queue = buildGraduatedQueue([], fresh);
    const freshIds = new Set(queue.map((s) => s.word.id));
    expect(freshIds.size).toBe(NEW_WORDS_PER_SESSION);
    expect(queue).toHaveLength(NEW_WORDS_PER_SESSION * SHOWS_PER_NEW_WORD);
  });

  it("кап настраивается параметром", () => {
    const fresh = Array.from({ length: 10 }, (_, i) => word(i + 1));
    expect(buildGraduatedQueue([], fresh, undefined, 5)).toHaveLength(5 * SHOWS_PER_NEW_WORD);
  });
});
