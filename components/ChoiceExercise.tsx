"use client";

import { useEffect, useRef, useState } from "react";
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
  /** блок над вариантами: картинка, часы, пример */
  prompt?: React.ReactNode;
  /** озвучка слова из вопроса: кнопка есть всегда, автоплей — по настройке */
  audioUrl?: string | null;
  autoPlay?: boolean;
};

export default function ChoiceExercise({
  exercise,
  onNext,
  explain,
  prompt,
  audioUrl,
  autoPlay = false,
}: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  function playAudio() {
    if (!audioUrl) return;
    audioRef.current ??= new Audio(audioUrl);
    const audio = audioRef.current;
    // повторный клик перезапускает с начала, а не играет поверх
    audio.pause();
    audio.currentTime = 0;
    audio.play().catch(() => {
      // автоплей до первого взаимодействия заблокирован — есть кнопка
    });
  }

  useEffect(() => {
    if (autoPlay) playAudio();
    return () => audioRef.current?.pause();
    // задание монтируется один раз (key на родителе)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      <div className="flex items-center justify-center gap-2">
        <h2 className="font-heading text-xl font-semibold">{exercise.question}</h2>
        {audioUrl && (
          <button
            type="button"
            onClick={playAudio}
            aria-label="Озвучить"
            title="Озвучить"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground/5 transition-colors hover:bg-foreground/10"
          >
            <span aria-hidden>🔊</span>
          </button>
        )}
      </div>
      {prompt && <div className="mt-4 flex justify-center">{prompt}</div>}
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
