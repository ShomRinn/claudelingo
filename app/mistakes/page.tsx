"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import Mascot from "@/components/Mascot";
import ChoiceExercise, { type ChoiceExerciseData } from "@/components/ChoiceExercise";
import AssembleExercise, { type AssembleExerciseData } from "@/components/AssembleExercise";
import {
  advanceSession,
  createSession,
  currentItem,
  isDone,
  remainingCount,
  type Session,
} from "@/lib/session";

type Mistake = {
  id: number;
  word_id: number | null;
  kind: string;
  source: string;
  payload: Record<string, unknown>;
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "done" }
  | { phase: "ready"; session: Session<Mistake> };

export default function MistakesPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [flipped, setFlipped] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    const res = await fetch("/api/mistake").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить ошибки." });
      return;
    }
    const body = await res.json();
    if (body.mistakes.length === 0) {
      setState({ phase: "done" });
    } else {
      setState({ phase: "ready", session: createSession<Mistake>(body.mistakes) });
    }
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function resolve(correct: boolean) {
    if (state.phase !== "ready") return;
    const mistake = currentItem(state.session);
    if (!mistake) return;
    if (correct) {
      const res = await fetch("/api/mistake/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: mistake.id }),
      }).catch(() => null);
      if (!res?.ok && res?.status !== 404) {
        // не удалось вычистить — не помечаем отработанной, иначе счётчики разойдутся
        setState({
          phase: "error",
          message: "Не удалось сохранить отработку. Обнови страницу.",
        });
        return;
      }
    }
    const next = advanceSession(state.session, correct ? "good" : "again");
    setFlipped(false);
    setAttempt((n) => n + 1);
    if (isDone(next)) {
      setState({ phase: "done" });
    } else {
      setState({ phase: "ready", session: next });
    }
  }

  const mistake = state.phase === "ready" ? currentItem(state.session) : null;

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-sm text-foreground/60 hover:text-foreground">
            ← К программе
          </Link>
          {state.phase === "ready" && (
            <span className="text-sm text-foreground/60">
              осталось: {remainingCount(state.session)}
            </span>
          )}
        </div>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю ошибки…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "done" && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="happy" size={110} />
            </div>
            <p className="mt-2 font-heading text-3xl font-semibold text-success">
              Ошибок нет!
            </p>
            <p className="mt-2 text-foreground/60">
              Все промахи отработаны. Так держать.
            </p>
          </div>
        )}

        {mistake && (
          <div className="mt-6">
            <p className="mb-3 text-sm font-medium tracking-wide text-accent uppercase">
              Работа над ошибками
            </p>
            <div className="rounded-2xl bg-surface p-6 shadow-sm">
              {mistake.source === "flashcard" && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setFlipped(true)}
                    className="w-full py-6"
                  >
                    <span className="font-heading text-3xl font-semibold">
                      {String(mistake.payload.lemma ?? "")}
                    </span>
                    {flipped ? (
                      <span className="mt-3 block text-lg text-foreground/80">
                        {String(mistake.payload.ru ?? "")}
                      </span>
                    ) : (
                      <span className="mt-3 block text-sm text-foreground/40">
                        вспомни перевод, затем тапни
                      </span>
                    )}
                  </button>
                  {flipped && (
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void resolve(false)}
                        className="rounded-xl border border-danger px-4 py-3 font-medium text-danger"
                      >
                        Ещё нет
                      </button>
                      <button
                        type="button"
                        onClick={() => void resolve(true)}
                        className="rounded-xl border border-success px-4 py-3 font-medium text-success"
                      >
                        Вспомнил
                      </button>
                    </div>
                  )}
                </div>
              )}

              {mistake.source === "lesson-choice" && (
                <ChoiceExercise
                  key={`${mistake.id}:${attempt}`}
                  exercise={mistake.payload as unknown as ChoiceExerciseData}
                  onNext={(ok) => void resolve(ok)}
                />
              )}

              {mistake.source === "lesson-assemble" && (
                <AssembleExercise
                  key={`${mistake.id}:${attempt}`}
                  exercise={mistake.payload as unknown as AssembleExerciseData}
                  onNext={(ok) => void resolve(ok)}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
