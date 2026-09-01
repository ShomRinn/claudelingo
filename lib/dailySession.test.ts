import { describe, expect, it } from "vitest";
import {
  DAILY_TTL_MS,
  localDayKey,
  parseSavedDaily,
  serializeDaily,
} from "./dailySession";
import type { DailyItem } from "./daily";

const items = [
  { kind: "mistake", mistake: { id: 1, word_id: null, kind: "other", source: "x", payload: {} } },
  { kind: "mistake", mistake: { id: 2, word_id: null, kind: "other", source: "x", payload: {} } },
] as DailyItem[];

const base = {
  items,
  dictionary: ["ačiū"],
  ruPool: ["спасибо"],
  index: 1,
  correctCount: 1,
  results: ["c", null] as ("c" | "w" | null)[],
};

describe("daily session persistence", () => {
  const now = Date.parse("2026-09-02T20:00:00");

  it("сериализация ↔ разбор в тот же день", () => {
    const saved = parseSavedDaily(serializeDaily(base, now), now + 60_000);
    expect(saved).not.toBeNull();
    expect(saved!.index).toBe(1);
    expect(saved!.results).toEqual(["c", null]);
    expect(saved!.day).toBe(localDayKey(new Date(now)));
  });

  it("чужой день и просроченная сессия не восстанавливаются", () => {
    const raw = serializeDaily(base, now);
    expect(parseSavedDaily(raw, now + 24 * 60 * 60 * 1000)).toBeNull();
    expect(parseSavedDaily(raw, now + DAILY_TTL_MS)).toBeNull();
  });

  it("битое и вышедшее за границы — null", () => {
    expect(parseSavedDaily(null, now)).toBeNull();
    expect(parseSavedDaily("{", now)).toBeNull();
    const out = JSON.parse(serializeDaily(base, now));
    out.index = 2; // == items.length: сессия завершена
    expect(parseSavedDaily(JSON.stringify(out), now)).toBeNull();
  });
});
