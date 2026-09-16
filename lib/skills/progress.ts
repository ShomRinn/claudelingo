import { applyAnswer, type LearnableWord } from "../learned";

/** Строка /api/skills. */
export type SkillRow = {
  item_key: string;
  answers_total: number;
  answers_correct: number;
  correct_streak: number;
};

export function progressFromRows(rows: SkillRow[]): Map<string, LearnableWord> {
  return new Map(
    rows.map((r) => [
      r.item_key,
      {
        answers_total: r.answers_total,
        answers_correct: r.answers_correct,
        correct_streak: r.correct_streak,
      },
    ]),
  );
}

/** Ответ сразу виден в шкале — не дожидаясь сервера. */
export function withAnswer(
  progress: Map<string, LearnableWord>,
  key: string,
  correct: boolean,
): Map<string, LearnableWord> {
  const next = new Map(progress);
  next.set(key, applyAnswer(progress.get(key) ?? {}, correct));
  return next;
}
