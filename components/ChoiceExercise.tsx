"use client";

import { useState } from "react";
import { playCorrectSound } from "@/lib/sound";

export type ChoiceExerciseData = {
  question: string;
  options: string[];
  correct: number;
};

type Props = {
  exercise: ChoiceExerciseData;
  /** вызывается по кнопке «Дальше»; wasCorrect — верен ли был ответ */
  onNext: (wasCorrect: boolean) => void;
  /** показывается после проверки при неверном ответе («Почему так?» и т.п.) */
  explain?: React.ReactNode;
};

export default function ChoiceExercise({ exercise, onNext, explain }: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);

  function optionClasses(index: number): string {
    const base =
      "w-full rounded-xl border px-4 py-3 text-left transition-colors";
    if (!checked) {
      return `${base} ${
        selected === index
          ? "border-accent bg-accent/10 font-medium"
          : "border-foreground/15 bg-surface hover:border-foreground/30"
      }`;
    }
    if (index === exercise.correct) {
      return `${base} anim-pop border-success bg-success/10 font-medium text-success`;
    }
    if (index === selected) {
      return `${base} anim-shake border-danger bg-danger/10 text-danger`;
    }
    return `${base} border-foreground/10 bg-surface text-foreground/70`;
  }

  return (
    <div>
      <h2 className="font-heading text-xl font-semibold">{exercise.question}</h2>
      <div className="mt-4 space-y-2">
        {exercise.options.map((option, index) => (
          <button
            key={index}
            type="button"
            disabled={checked}
            onClick={() => setSelected(index)}
            className={optionClasses(index)}
          >
            {option}
          </button>
        ))}
      </div>
      {checked && selected !== exercise.correct && explain}
      {checked ? (
        <button
          type="button"
          onClick={() => onNext(selected === exercise.correct)}
          className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
        >
          Дальше
        </button>
      ) : (
        <button
          type="button"
          disabled={selected === null}
          onClick={() => {
            setChecked(true);
            if (selected === exercise.correct) playCorrectSound();
          }}
          className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
        >
          Проверить
        </button>
      )}
    </div>
  );
}
