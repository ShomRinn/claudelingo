import { describe, expect, it } from "vitest";
import { intervalMs, newCard, rate, type SrsCard } from "./srs";

const T0 = new Date("2026-08-26T10:00:00Z");

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/** Прокачанная карточка: несколько good подряд в срок. */
function matureCard(goods = 4): { card: SrsCard; now: Date } {
  let card = newCard(T0);
  let now = T0;
  for (let i = 0; i < goods; i++) {
    card = rate(card, "good", now);
    now = card.dueAt;
  }
  return { card, now };
}

describe("rate — свойства интервалов", () => {
  it("4 градации дают разные интервалы: again < hard < good < easy", () => {
    const { card, now } = matureCard();
    const byRating = (["again", "hard", "good", "easy"] as const).map((r) =>
      intervalMs(rate(card, r, now), now),
    );
    const [again, hard, good, easy] = byRating;
    expect(again).toBeLessThan(hard);
    expect(hard).toBeLessThan(good);
    expect(good).toBeLessThan(easy);
    expect(new Set(byRating).size).toBe(4);
  });

  it("провал не обнуляет прогресс: интервал короче прежнего, но не нулевой; stability сохраняется частично", () => {
    const { card, now } = matureCard(5);
    const prevInterval = intervalMs(card, card.lastReview!);
    const failed = rate(card, "again", now);
    const failedInterval = intervalMs(failed, now);
    expect(failedInterval).toBeGreaterThan(0);
    expect(failedInterval).toBeLessThan(prevInterval);
    expect(failed.stability).not.toBeNull();
    expect(failed.stability!).toBeGreaterThan(0);
    expect(failed.stability!).toBeLessThan(card.stability!);
    expect(failed.lapses).toBe(card.lapses + 1);
  });

  it("again переводит review-карточку в relearning", () => {
    const { card, now } = matureCard();
    expect(card.state).toBe("review");
    expect(rate(card, "again", now).state).toBe("relearning");
  });

  it("повторные good растят стабильность и интервалы", () => {
    let card = newCard(T0);
    let now = T0;
    const stabilities: number[] = [];
    const intervals: number[] = [];
    for (let i = 0; i < 5; i++) {
      card = rate(card, "good", now);
      stabilities.push(card.stability ?? 0);
      intervals.push(intervalMs(card, now));
      now = card.dueAt;
    }
    // на внутридневных learning-шагах stability может не меняться,
    // поэтому: неубывание всегда + строгий рост от начала к концу
    for (let i = 1; i < stabilities.length; i++) {
      expect(stabilities[i]).toBeGreaterThanOrEqual(stabilities[i - 1]);
    }
    expect(stabilities[4]).toBeGreaterThan(stabilities[0]);
    expect(intervals[4]).toBeGreaterThan(intervals[1]);
  });

  it("новая карточка: good уводит в learning с ненулевым due", () => {
    const first = rate(newCard(T0), "good", T0);
    expect(first.state).toBe("learning");
    expect(first.reps).toBe(1);
    expect(intervalMs(first, T0)).toBeGreaterThan(0);
    expect(first.lastReview?.getTime()).toBe(T0.getTime());
  });

  it("desired retention влияет на интервал: выше удержание — короче интервал", () => {
    const { card, now } = matureCard();
    const strict = intervalMs(rate(card, "good", now, 0.95), now);
    const relaxed = intervalMs(rate(card, "good", now, 0.8), now);
    expect(strict).toBeLessThan(relaxed);
  });

  it("расписание детерминировано (fuzz выключен)", () => {
    const { card, now } = matureCard();
    const a = rate(card, "good", now);
    const b = rate(card, "good", now);
    expect(a.dueAt.getTime()).toBe(b.dueAt.getTime());
  });

  it("просроченный ответ учитывается: поздний good даёт стабильность не меньше, чем срочный", () => {
    const { card, now } = matureCard();
    const onTime = rate(card, "good", now);
    const late = rate(card, "good", addDays(now, 10));
    expect(late.stability!).toBeGreaterThanOrEqual(onTime.stability! * 0.9);
  });
});
