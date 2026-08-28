import { describe, expect, it } from "vitest";
import {
  PRACTICE_TTL_MS,
  parseSavedPractice,
  serializePractice,
} from "./practiceSession";
import type { PracticeItem } from "./lessonPractice";

const items = [
  { kind: "choice", exercise: { question: "q", options: ["a", "b", "c", "d"], correct: 0 } },
  { kind: "choice", exercise: { question: "q2", options: ["a", "b", "c", "d"], correct: 1 } },
] as unknown as PracticeItem[];

const NOW = 1_756_000_000_000;

describe("parseSavedPractice: сессия практики переживает закрытие вкладки", () => {
  it("раундтрип: что сохранили, то и восстановили", () => {
    const raw = serializePractice({ items, dictionary: ["namas"], index: 1, correct: 1 }, NOW);
    const parsed = parseSavedPractice(raw, NOW + 60_000);
    expect(parsed).not.toBeNull();
    expect(parsed!.index).toBe(1);
    expect(parsed!.correct).toBe(1);
    expect(parsed!.items).toHaveLength(2);
    expect(parsed!.dictionary).toEqual(["namas"]);
  });

  it("просроченная сессия (12 часов) не восстанавливается", () => {
    const raw = serializePractice({ items, dictionary: [], index: 0, correct: 0 }, NOW);
    expect(parseSavedPractice(raw, NOW + PRACTICE_TTL_MS)).toBeNull();
    expect(parseSavedPractice(raw, NOW + PRACTICE_TTL_MS - 1)).not.toBeNull();
  });

  it("индекс за границами набора — сессия отбрасывается", () => {
    const raw = serializePractice({ items, dictionary: [], index: 2, correct: 2 }, NOW);
    expect(parseSavedPractice(raw, NOW)).toBeNull();
    const negative = serializePractice({ items, dictionary: [], index: -1, correct: 0 }, NOW);
    expect(parseSavedPractice(negative, NOW)).toBeNull();
  });

  it("мусор и пустота — null, без исключений", () => {
    expect(parseSavedPractice(null, NOW)).toBeNull();
    expect(parseSavedPractice("не json", NOW)).toBeNull();
    expect(parseSavedPractice("{}", NOW)).toBeNull();
    expect(
      parseSavedPractice(JSON.stringify({ items: [], dictionary: [], index: 0, correct: 0, savedAt: NOW }), NOW),
    ).toBeNull();
  });
});
