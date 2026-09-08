import { describe, expect, it } from "vitest";
import { isLearned, LEARNED_STABILITY_DAYS } from "./learned";
import { newCard, rate } from "./srs";

describe("когда слово выучено", () => {
  it("нужны и фаза повторений, и месяц стабильности", () => {
    expect(isLearned({ state: "review", stability: LEARNED_STABILITY_DAYS })).toBe(true);
    expect(isLearned({ state: "review", stability: 120 })).toBe(true);
    expect(isLearned({ state: "review", stability: 29.9 })).toBe(false);
    // то же слово в переучивании выученным не считается
    expect(isLearned({ state: "relearning", stability: 90 })).toBe(false);
    expect(isLearned({ state: "learning", stability: 90 })).toBe(false);
    expect(isLearned({ state: "new", stability: null })).toBe(false);
  });

  it("новое слово не выучено, а верные ответы растят стабильность", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    let card = newCard(now);
    expect(isLearned({ state: card.state, stability: card.stability })).toBe(false);

    let day = now;
    for (let i = 0; i < 8; i++) {
      card = rate(card, "good", day);
      day = card.dueAt; // отвечаем ровно в срок повторения
    }
    expect(card.state).toBe("review");
    expect(card.stability ?? 0).toBeGreaterThan(LEARNED_STABILITY_DAYS);
    expect(isLearned({ state: card.state, stability: card.stability })).toBe(true);
  });

  it("ошибка снимает статус выученного", () => {
    const now = new Date("2026-01-01T10:00:00Z");
    let card = newCard(now);
    let day = now;
    for (let i = 0; i < 8; i++) {
      card = rate(card, "good", day);
      day = card.dueAt;
    }
    const lapsed = rate(card, "again", day);
    expect(isLearned({ state: lapsed.state, stability: lapsed.stability })).toBe(false);
  });
});
