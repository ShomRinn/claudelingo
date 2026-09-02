"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import WhyButton from "@/components/WhyButton";
import { checkEnding, type EndingExercise, type EndingVerdict } from "@/lib/morph/ending";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; exercises: EndingExercise[] };

const VERDICT_TEXT: Record<EndingVerdict, { text: string; classes: string }> = {
  correct: { text: "Точно!", classes: "text-success" },
  "diacritic-warning": { text: "Засчитано, но следи за диакритикой", classes: "text-accent" },
  wrong: { text: "Неверно", classes: "text-danger" },
};

export default function EndingsPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [verdict, setVerdict] = useState<EndingVerdict | null>(null);
  const [counts, setCounts] = useState({ correct: 0, almost: 0, wrong: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/exercise/endings?count=10").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось собрать тренировку." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", exercises: body.exercises ?? [] });
    setIndex(0);
    setInput("");
    setVerdict(null);
    setCounts({ correct: 0, almost: 0, wrong: 0 });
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

  useEffect(() => {
    if (exercise) inputRef.current?.focus();
  }, [exercise]);

  function check() {
    if (!exercise || verdict !== null || input.trim().length === 0) return;
    const v = checkEnding(input, exercise.ending, exercise.paradigmEndings);
    setVerdict(v);
    if (v === "correct") setCounts((c) => ({ ...c, correct: c.correct + 1 }));
    else if (v === "diacritic-warning") setCounts((c) => ({ ...c, almost: c.almost + 1 }));
    else {
      setCounts((c) => ({ ...c, wrong: c.wrong + 1 }));
      // промах по флексии — в «Работу над ошибками»
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: exercise.wordId,
          kind: "morph",
          source: "endings",
          payload: {
            lemma: exercise.lemma,
            ru: exercise.ru,
            targetKey: exercise.targetKey,
            question: exercise.question,
            correct: exercise.stem + exercise.ending,
            answered: exercise.stem + input.trim(),
          },
        }),
      }).catch(() => null);
    }
  }

  function next() {
    setIndex((i) => i + 1);
    setInput("");
    setVerdict(null);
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
            <Spinner text="Собираю тренировку окончаний…" />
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
              Тренировка строится на словах с заполненными формами. Зайди в «Слова» и нажми
              «Заполнить формы» — потом возвращайся.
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
            {counts.wrong === 0 && <Confetti />}
            <div className="flex justify-center">
              <Mascot mood={counts.wrong === 0 ? "cheer" : "happy"} size={110} />
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div>
                <dt className="text-sm text-foreground/70">точно</dt>
                <dd className="font-heading text-2xl font-semibold text-success">
                  {counts.correct}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/70">почти</dt>
                <dd className="font-heading text-2xl font-semibold text-accent">{counts.almost}</dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/70">мимо</dt>
                <dd className="font-heading text-2xl font-semibold text-danger">{counts.wrong}</dd>
              </div>
            </dl>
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
          <div key={index} className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm">
            <p className="text-sm text-foreground/70">Заполни окончание</p>
            <p className="mt-4 font-heading text-lg">{exercise.question}</p>
            <div className="mt-5 flex items-baseline justify-center gap-0 font-mono text-2xl">
              <span>{exercise.stem}</span>
              <input
                ref={inputRef}
                type="text"
                value={input}
                disabled={verdict !== null}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (verdict === null ? check : next)();
                }}
                placeholder="…"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                size={6}
                className="w-28 rounded-lg border-b-2 border-accent bg-background px-2 py-1 text-left outline-none"
              />
            </div>
            {verdict === null ? (
              <button
                type="button"
                disabled={input.trim().length === 0}
                onClick={check}
                className="mt-5 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
              >
                Проверить
              </button>
            ) : (
              <div className="mt-5">
                <p className={`font-medium ${VERDICT_TEXT[verdict].classes}`}>
                  {VERDICT_TEXT[verdict].text}
                </p>
                <p className="mt-2 text-sm text-foreground/70">
                  Правильно:{" "}
                  <span className="font-mono font-medium text-foreground">
                    {exercise.stem}
                    <span className="text-accent">{exercise.ending}</span>
                  </span>
                </p>
                {verdict === "wrong" && (
                  <WhyButton
                    lemma={exercise.lemma}
                    form={exercise.stem + exercise.ending}
                    hint={exercise.question}
                  />
                )}
                <button
                  type="button"
                  onClick={next}
                  className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
                >
                  Дальше
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
