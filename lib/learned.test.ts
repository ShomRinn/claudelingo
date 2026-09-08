import { describe, expect, it } from "vitest";
import {
  accuracyOf,
  applyAnswer,
  isCorrectAnswer,
  isLearned,
  LEARNED_ACCURACY,
  LEARNED_STREAK,
  LEARNED_STREAK_STRONG,
  streakToLearn,
} from "./learned";

/**
 * «Выучено» считается по самой учёбе, а не по календарю: заниматься можно
 * рвано — неделю не заходить, потом ответить слово десять раз за вечер.
 */

describe("критерий «выучено»", () => {
  it("нужны и серия подряд, и общая точность", () => {
    expect(isLearned({ answers_total: 5, answers_correct: 5, correct_streak: 5 })).toBe(true);
    // серия набрана, но в прошлом много ошибок
    expect(isLearned({ answers_total: 12, answers_correct: 6, correct_streak: 5 })).toBe(false);
    // точность отличная, но серия ещё не дотянула
    expect(isLearned({ answers_total: 10, answers_correct: 10, correct_streak: 4 })).toBe(false);
  });

  it("слово без ответов не выучено", () => {
    expect(isLearned({})).toBe(false);
    expect(isLearned({ answers_total: 0, answers_correct: 0, correct_streak: 0 })).toBe(false);
    expect(accuracyOf({})).toBe(0);
  });

  it("порог точности — ровно на границе тоже засчитывается", () => {
    const word = { answers_total: 10, answers_correct: 8, correct_streak: LEARNED_STREAK };
    expect(accuracyOf(word)).toBe(LEARNED_ACCURACY);
    expect(isLearned(word)).toBe(true);
  });
});

describe("учёт ответа", () => {
  it("опечатка и диакритика серию не рвут, «снова» — рвёт", () => {
    expect(isCorrectAnswer("good")).toBe(true);
    expect(isCorrectAnswer("easy")).toBe(true);
    expect(isCorrectAnswer("hard")).toBe(true);
    expect(isCorrectAnswer("again")).toBe(false);
  });

  it("верный ответ растит серию и точность", () => {
    let w = { answers_total: 2, answers_correct: 2, correct_streak: 2 };
    w = applyAnswer(w, true);
    expect(w).toEqual({ answers_total: 3, answers_correct: 3, correct_streak: 3 });
  });

  it("ошибка обнуляет серию, но история ответов сохраняется", () => {
    const w = applyAnswer({ answers_total: 4, answers_correct: 4, correct_streak: 4 }, false);
    expect(w).toEqual({ answers_total: 5, answers_correct: 4, correct_streak: 0 });
  });

  it("пять верных подряд после ошибки возвращают статус", () => {
    let w = { answers_total: 5, answers_correct: 4, correct_streak: 0 };
    for (let i = 0; i < LEARNED_STREAK; i++) w = applyAnswer(w, true);
    expect(w.correct_streak).toBe(LEARNED_STREAK);
    expect(isLearned(w)).toBe(true);
  });
});

describe("длинная серия вместо точности", () => {
  it("десять верных подряд засчитываются при любой ранней истории", () => {
    // слово с провальным началом: много ошибок, но теперь десять подряд верно
    const bad = { answers_total: 20, answers_correct: 12, correct_streak: 10 };
    expect(accuracyOf(bad)).toBeLessThan(LEARNED_ACCURACY);
    expect(isLearned(bad)).toBe(true);
  });

  it("девяти подряд при низкой точности ещё не хватает", () => {
    expect(isLearned({ answers_total: 20, answers_correct: 11, correct_streak: 9 })).toBe(false);
  });

  it("считает, сколько верных подряд осталось", () => {
    expect(streakToLearn({ answers_total: 5, answers_correct: 5, correct_streak: 5 })).toBe(0);
    // точность хорошая — нужен обычный порог
    expect(streakToLearn({ answers_total: 4, answers_correct: 4, correct_streak: 2 })).toBe(3);
    // точность провальная — путь через длинную серию
    const bad = { answers_total: 3, answers_correct: 1, correct_streak: 0 };
    const need = streakToLearn(bad);
    expect(need).toBeGreaterThan(LEARNED_STREAK);
    expect(need).toBeLessThanOrEqual(LEARNED_STREAK_STRONG);
  });
});
