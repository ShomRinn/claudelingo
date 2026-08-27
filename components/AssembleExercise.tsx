"use client";

import { useMemo, useState } from "react";
import { isAnswerAccepted, phraseChips } from "@/lib/assemble";

export type AssembleExerciseData = {
  ru: string;
  lt: string;
  alternatives: string[];
};

type Props = {
  exercise: AssembleExerciseData;
  onNext: (wasCorrect: boolean) => void;
};

function shuffle(chips: string[]): string[] {
  const result = [...chips];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  // перемешанный порядок не должен случайно совпасть с исходным
  if (result.length > 1 && result.every((w, i) => w === chips[i])) {
    [result[0], result[1]] = [result[1], result[0]];
  }
  return result;
}

export default function AssembleExercise({ exercise, onNext }: Props) {
  // чипы адресуются индексом, а не текстом — слова могут повторяться
  const pool = useMemo(() => shuffle(phraseChips(exercise.lt)), [exercise.lt]);
  const [answer, setAnswer] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const [correct, setCorrect] = useState(false);

  const remaining = pool.map((_, i) => i).filter((i) => !answer.includes(i));

  function check() {
    const text = answer.map((i) => pool[i]).join(" ");
    setCorrect(isAnswerAccepted(text, exercise.lt, exercise.alternatives));
    setChecked(true);
  }

  return (
    <div>
      <h2 className="font-heading text-xl font-semibold">{exercise.ru}</h2>
      <p className="mt-1 text-sm text-foreground/70">Собери фразу по-литовски</p>

      <div
        className={`mt-4 flex min-h-14 flex-wrap items-center gap-2 rounded-xl border px-3 py-2 ${
          !checked
            ? "border-foreground/15 bg-background"
            : correct
              ? "border-success bg-success/10"
              : "border-danger bg-danger/10"
        }`}
      >
        {answer.length === 0 && (
          <span className="text-sm text-foreground/40">Нажимай на слова внизу</span>
        )}
        {answer.map((chipIndex) => (
          <button
            key={chipIndex}
            type="button"
            disabled={checked}
            onClick={() => setAnswer((a) => a.filter((i) => i !== chipIndex))}
            className="rounded-lg bg-surface px-3 py-1.5 shadow-sm"
          >
            {pool[chipIndex]}
          </button>
        ))}
      </div>

      <div className="mt-3 flex min-h-11 flex-wrap gap-2">
        {remaining.map((chipIndex) => (
          <button
            key={chipIndex}
            type="button"
            disabled={checked}
            onClick={() => setAnswer((a) => [...a, chipIndex])}
            className="rounded-lg border border-foreground/15 bg-surface px-3 py-1.5 shadow-sm transition-colors hover:border-accent"
          >
            {pool[chipIndex]}
          </button>
        ))}
      </div>

      {checked && !correct && (
        <p className="mt-4 text-sm">
          Правильно: <span className="font-medium text-success">{exercise.lt}</span>
        </p>
      )}

      {checked ? (
        <button
          type="button"
          onClick={() => onNext(correct)}
          className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
        >
          Дальше
        </button>
      ) : (
        <button
          type="button"
          disabled={answer.length === 0}
          onClick={check}
          className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
        >
          Проверить
        </button>
      )}
    </div>
  );
}
