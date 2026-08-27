import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { NOUN_FORM_KEYS, isCompleteNounParadigm } from "./morph/types";
import { formChoice, type FormWord } from "./morph/generate";
import { commonStem, endingInput } from "./morph/ending";
import { transformTask } from "./morph/transform";
import { newCard, rate, type SrsCard, type SrsRating } from "./srs";

/**
 * Property-based тесты движков (шаг 57): произвольные полные парадигмы
 * и произвольные последовательности оценок не должны ломать генераторы
 * и FSRS-инварианты.
 */

const LT_LOWER = "abcdefgijklmnoprstuvyzāąčęėįšųūž";

/** Произвольная основа из литовских букв. */
const stemArb = fc
  .array(fc.constantFrom(...LT_LOWER.split("")), { minLength: 3, maxLength: 7 })
  .map((chars) => chars.join(""));

/** Произвольное окончание (может совпадать у разных клеток — как в жизни). */
const endingArb = fc
  .array(fc.constantFrom(...LT_LOWER.split("")), { minLength: 1, maxLength: 4 })
  .map((chars) => chars.join(""));

/** Полная именная парадигма: stem + 14 окончаний. */
const paradigmWordArb: fc.Arbitrary<FormWord> = fc
  .record({
    stem: stemArb,
    endings: fc.array(endingArb, {
      minLength: NOUN_FORM_KEYS.length,
      maxLength: NOUN_FORM_KEYS.length,
    }),
  })
  .map(({ stem, endings }) => ({
    id: 1,
    lemma: stem + endings[0],
    ru: "перевод",
    pos: "noun",
    morphology: Object.fromEntries(
      NOUN_FORM_KEYS.map((key, i) => [key, stem + endings[i]]),
    ),
  }));

describe("property: генераторы дриллов на любой полной парадигме", () => {
  it("formChoice: либо null (мало различных форм), либо валидное задание", () => {
    fc.assert(
      fc.property(
        paradigmWordArb,
        fc.constantFrom(...NOUN_FORM_KEYS),
        fc.integer({ min: 1, max: 1_000_000 }),
        (word, targetKey, seed) => {
          let s = seed;
          const rng = () => {
            s = (s * 9301 + 49297) % 233280;
            return s / 233280;
          };
          expect(isCompleteNounParadigm(word.morphology)).toBe(true);
          const exercise = formChoice(word, targetKey, rng);
          const distinct = new Set(Object.values(word.morphology!)).size;
          if (exercise === null) {
            // null допустим только когда различных форм меньше четырёх
            expect(distinct).toBeLessThan(4);
            return;
          }
          expect(exercise.options).toHaveLength(4);
          expect(new Set(exercise.options).size).toBe(4);
          expect(exercise.options[exercise.correct]).toBe(word.morphology![targetKey]);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("endingInput: основа — общий префикс, окончание восстанавливает форму", () => {
    fc.assert(
      fc.property(paradigmWordArb, fc.constantFrom(...NOUN_FORM_KEYS), (word, targetKey) => {
        const exercise = endingInput(word, targetKey);
        if (exercise === null) return; // короткая основа или пустое окончание
        expect(exercise.stem).toBe(commonStem(Object.values(word.morphology!)));
        expect(exercise.stem + exercise.ending).toBe(word.morphology![targetKey]);
      }),
      { numRuns: 300 },
    );
  });

  it("transformTask: любая пара клеток даёт валидное задание или честный null", () => {
    fc.assert(
      fc.property(
        paradigmWordArb,
        fc.constantFrom(...NOUN_FORM_KEYS),
        fc.constantFrom(...NOUN_FORM_KEYS),
        (word, fromKey, toKey) => {
          const task = transformTask(word, fromKey, toKey);
          const m = word.morphology!;
          if (fromKey === toKey || m[fromKey] === m[toKey]) {
            expect(task).toBeNull();
            return;
          }
          expect(task).not.toBeNull();
          expect(task!.given).toBe(m[fromKey]);
          expect(task!.expected).toBe(m[toKey]);
        },
      ),
      { numRuns: 300 },
    );
  });
});

const ratingArb = fc.constantFrom<SrsRating>("again", "hard", "good", "easy");

describe("property: FSRS на любой последовательности оценок", () => {
  it("инварианты состояния: due в будущем, difficulty в границах, счётчики растут", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({ rating: ratingArb, gapHours: fc.integer({ min: 1, max: 24 * 60 }) }),
          { minLength: 1, maxLength: 25 },
        ),
        (steps) => {
          let now = new Date("2026-01-01T00:00:00Z");
          let card: SrsCard = newCard(now);
          let prevReps = 0;
          let prevLapses = 0;
          for (const step of steps) {
            now = new Date(now.getTime() + step.gapHours * 3600 * 1000);
            card = rate(card, step.rating, now);
            expect(card.dueAt.getTime()).toBeGreaterThan(now.getTime());
            expect(card.stability).toBeGreaterThan(0);
            expect(card.difficulty).toBeGreaterThanOrEqual(1);
            expect(card.difficulty).toBeLessThanOrEqual(10);
            expect(card.reps).toBe(prevReps + 1);
            expect(card.lapses).toBeGreaterThanOrEqual(prevLapses);
            if (step.rating === "again" && prevReps > 0) {
              expect(card.lapses).toBeGreaterThanOrEqual(prevLapses);
            }
            prevReps = card.reps;
            prevLapses = card.lapses;
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it("осмысленная монотонность: серия good в review даёт неубывающие интервалы", () => {
    fc.assert(
      fc.property(fc.integer({ min: 3, max: 10 }), (goods) => {
        let now = new Date("2026-01-01T00:00:00Z");
        let card: SrsCard = newCard(now);
        let prevInterval = 0;
        for (let i = 0; i < goods; i++) {
          card = rate(card, "good", now);
          const interval = card.dueAt.getTime() - now.getTime();
          expect(interval).toBeGreaterThanOrEqual(prevInterval * 0.999);
          prevInterval = interval;
          // отвечаем ровно в срок
          now = card.dueAt;
        }
        // провал после серии good резко сокращает интервал против последнего
        card = rate(card, "again", now);
        const after = card.dueAt.getTime() - now.getTime();
        expect(after).toBeLessThan(prevInterval);
      }),
      { numRuns: 50 },
    );
  });
});
