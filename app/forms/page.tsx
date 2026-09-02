"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ChoiceExercise from "@/components/ChoiceExercise";
import WhyButton from "@/components/WhyButton";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import type { FormExercise } from "@/lib/morph/generate";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; exercises: FormExercise[] };

export default function FormsPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);

  const load = useCallback(async () => {
    const res = await fetch("/api/exercise/forms?count=10").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось собрать тренировку." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", exercises: body.exercises ?? [] });
    setIndex(0);
    setCorrectCount(0);
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const exercises = state.phase === "ready" ? state.exercises : [];
  const exercise = index < exercises.length ? exercises[index] : null;
  const done = state.phase === "ready" && exercises.length > 0 && index >= exercises.length;

  function next(wasCorrect: boolean) {
    if (!exercise) return;
    if (wasCorrect) setCorrectCount((c) => c + 1);
    else {
      // промах по форме — в «Работу над ошибками»
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: exercise.wordId,
          kind: "morph",
          source: "forms",
          payload: {
            lemma: exercise.lemma,
            ru: exercise.ru,
            targetKey: exercise.targetKey,
            question: exercise.question,
            correct: exercise.options[exercise.correct],
          },
        }),
      }).catch(() => null);
    }
    setIndex((i) => i + 1);
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          {state.phase === "ready" && exercises.length > 0 && !done && (
            <span className="text-sm text-foreground/70">
              {index + 1} из {exercises.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">Материал: весь твой словарь, изучаемые слова — чаще, свежие главы — в приоритете.</p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю тренировку форм…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && exercises.length === 0 && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Пока не из чего собрать</p>
            <p className="mt-2 text-sm text-foreground/70">
              Тренировка строится на словах с заполненными формами склонения и спряжения.
              Зайди в «Слова» и нажми «Заполнить формы» — потом возвращайся.
            </p>
            <Link
              href="/vocab"
              className="mt-6 inline-block rounded-xl bg-accent px-5 py-3 font-medium text-accent-ink"
            >
              К словам
            </Link>
          </div>
        )}

        {done && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            {correctCount === exercises.length && <Confetti />}
            <div className="flex justify-center">
              <Mascot mood={correctCount === exercises.length ? "cheer" : "happy"} size={110} />
            </div>
            <p className="mt-2 font-heading text-3xl font-semibold text-success">
              {correctCount} из {exercises.length}
            </p>
            <p className="mt-2 text-sm text-foreground/70">формы выбраны верно</p>
            <button
              type="button"
              onClick={() => {
                setState({ phase: "loading" });
                started.current = false;
                void load();
              }}
              className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Ещё раз
            </button>
          </div>
        )}

        {exercise && (
          <div
            key={index}
            className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm"
          >
            <p className="mb-4 text-center text-sm text-foreground/70">Выбери форму</p>
            <ChoiceExercise
              key={index}
              exercise={exercise}
              onNext={next}
              explain={
                <WhyButton
                  lemma={exercise.lemma}
                  form={exercise.options[exercise.correct]}
                  hint={exercise.question}
                />
              }
            />
          </div>
        )}
      </div>
    </main>
  );
}
