import { describe, expect, it } from "vitest";
import {
  advanceSession,
  createSession,
  currentItem,
  isDone,
  remainingCount,
  REQUEUE_GAP,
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
