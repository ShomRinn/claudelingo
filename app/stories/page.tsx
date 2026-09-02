"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ChoiceExercise from "@/components/ChoiceExercise";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import type { StoryContent } from "@/lib/story";

type State =
  | { phase: "loading" }
  | { phase: "empty" }
  | { phase: "generating" }
  // retry: какой шаг провалился — от этого зависит, что повторяет кнопка
  | { phase: "error"; message: string; retry: "load" | "generate" }
  | { phase: "ready"; story: StoryContent; validated: boolean };

export default function StoriesPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [shownRu, setShownRu] = useState<Set<number>>(new Set());
  const [questionIndex, setQuestionIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);

  const apply = useCallback(
    (body: { story: StoryContent | null; validated?: boolean }) => {
      if (!body.story) {
        setState({ phase: "empty" });
        return;
      }
      setState({ phase: "ready", story: body.story, validated: body.validated ?? false });
      setShownRu(new Set());
      setQuestionIndex(0);
      setCorrectCount(0);
      setFinished(false);
    },
    [],
  );

  const load = useCallback(async () => {
    const res = await fetch("/api/story").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить историю.", retry: "load" });
      return;
    }
    apply(await res.json());
  }, [apply]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function generate() {
    setState({ phase: "generating" });
    const res = await fetch("/api/story", { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      const body = await res?.json().catch(() => null);
      setState({
        phase: "error",
        message: body?.error ?? "Не удалось сочинить историю.",
        retry: "generate",
      });
      return;
    }
    apply(await res.json());
  }

  const story = state.phase === "ready" ? state.story : null;
  const validated = state.phase === "ready" ? state.validated : true;
  const question = story?.questions[questionIndex] ?? null;

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          {story && !finished && (
            <span className="text-sm text-foreground/70">
              вопрос {Math.min(questionIndex + 1, story.questions.length)} из{" "}
              {story.questions.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">
          Материал: история из изученной лексики; перевод абзаца — по тапу.
        </p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Открываю историю…" />
          </div>
        )}

        {state.phase === "generating" && (
          <div className="mt-6">
            <Spinner text="Сочиняю историю из твоих слов и проверяю литовский… минута-другая." />
          </div>
        )}

        {state.phase === "error" && (
          <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{state.message}</p>
            {state.retry === "generate" ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void generate()}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
                >
                  Сочинить заново
                </button>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="rounded-lg bg-foreground/5 px-4 py-2 text-sm font-medium text-foreground/70 hover:bg-foreground/10"
                >
                  Открыть последнюю историю
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void load()}
                className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
              >
                Обновить
              </button>
            )}
          </div>
        )}

        {state.phase === "empty" && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Истории</p>
            <p className="mt-2 text-sm text-foreground/70">
              Короткий текст из уже изученных слов, с переводом по абзацам и вопросами
              на понимание.
            </p>
            <button
              type="button"
              onClick={() => void generate()}
              className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Сочинить историю
            </button>
          </div>
        )}

        {story && (
          <div className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm">
            <h1 className="text-center font-heading text-2xl font-semibold">{story.title}</h1>
            {!validated && (
              <p className="mt-1 text-center text-xs text-foreground/70">
                ⚠ автопроверка литовского не прошла полностью
              </p>
            )}
            <div className="mt-5 space-y-4">
              {story.paragraphs.map((p, i) => (
                <div key={i}>
                  <p className="lesson-theory text-[17px] leading-relaxed">{p.lt}</p>
                  {shownRu.has(i) ? (
                    <p className="mt-1 text-sm text-foreground/70">{p.ru}</p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShownRu((prev) => new Set([...prev, i]))}
                      className="mt-1 text-xs font-medium text-accent hover:underline"
                    >
                      показать перевод
                    </button>
                  )}
                </div>
              ))}
            </div>

            {!finished && question && (
              <div className="mt-8 border-t border-foreground/10 pt-6">
                <ChoiceExercise
                  key={questionIndex}
                  exercise={question}
                  onNext={(ok) => {
                    if (ok) setCorrectCount((c) => c + 1);
                    if (questionIndex + 1 >= story.questions.length) {
                      setFinished(true);
                      setShownRu(new Set(story.paragraphs.map((_, i) => i)));
                    } else {
                      setQuestionIndex((i) => i + 1);
                    }
                  }}
                />
              </div>
            )}

            {finished && (
              <div className="relative mt-8 overflow-hidden border-t border-foreground/10 pt-6 text-center">
                {correctCount === story.questions.length && <Confetti />}
                <div className="flex justify-center">
                  <Mascot
                    mood={correctCount === story.questions.length ? "cheer" : "happy"}
                    size={90}
                  />
                </div>
                <p className="mt-2 font-heading text-xl font-semibold">
                  Понято {correctCount} из {story.questions.length}
                </p>
                <button
                  type="button"
                  onClick={() => void generate()}
                  className="mt-5 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
                >
                  Новая история
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
