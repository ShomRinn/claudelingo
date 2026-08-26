"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Spinner from "@/components/Spinner";
import ChoiceExercise from "@/components/ChoiceExercise";
import AssembleExercise from "@/components/AssembleExercise";
import Mascot from "@/components/Mascot";
import Confetti from "@/components/Confetti";
import AudioButton from "@/components/AudioButton";
import type { LessonContent } from "@/lib/lesson";

type LessonResponse = {
  lesson: LessonContent;
  validated: boolean;
  cached: boolean;
  chapter: { id: number; title: string; status: "new" | "generated" | "done" };
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: LessonResponse };

export default function LessonPage(props: PageProps<"/lesson/[chapterId]">) {
  const { chapterId } = use(props.params);
  const [state, setState] = useState<State>({ phase: "loading" });
  const [wordIds, setWordIds] = useState<Record<string, number>>({});
  const router = useRouter();
  const [mode, setMode] = useState<"lesson" | "exercises" | "finished">("lesson");
  const [exerciseIndex, setExerciseIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [marking, setMarking] = useState(false);
  const [markError, setMarkError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);

  const load = useCallback(async () => {
    setState({ phase: "loading" });
    let res: Response;
    try {
      res = await fetch("/api/lesson", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapterId: Number(chapterId) }),
      });
    } catch {
      setState({ phase: "error", message: "Обрыв сети. Проверь соединение." });
      return;
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setState({
        phase: "error",
        message: body?.error ?? `Сервер ответил ${res.status}`,
      });
      return;
    }
    setState({ phase: "ready", data: await res.json() });
    // id слов из словаря — для кнопок озвучки в списке слов (единый кэш)
    const vocabRes = await fetch("/api/vocab").catch(() => null);
    if (vocabRes?.ok) {
      const body = await vocabRes.json();
      setWordIds(
        Object.fromEntries(
          (body.words as { id: number; lemma: string }[]).map((w) => [
            w.lemma.trim().toLowerCase(),
            w.id,
          ]),
        ),
      );
    }
  }, [chapterId]);

  // guard от двойного вызова эффекта (StrictMode): повторный POST запустил бы
  // вторую генерацию урока параллельно
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const exercises: LessonContent["exercises"] =
    state.phase === "ready" ? state.data.lesson.exercises : [];

  function finishExercise(wasCorrect: boolean) {
    if (wasCorrect) {
      setCorrectCount((n) => n + 1);
    } else {
      const exercise = exercises[exerciseIndex];
      // промах — в очередь ошибок; fire-and-forget
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "other",
          source: exercise.type === "choice" ? "lesson-choice" : "lesson-assemble",
          payload: exercise,
        }),
      }).catch(() => null);
    }
    if (exerciseIndex + 1 >= exercises.length) {
      setMode("finished");
    } else {
      setExerciseIndex((i) => i + 1);
    }
  }

  async function refreshExercises() {
    if (state.phase !== "ready") return;
    setRefreshing(true);
    setRefreshError(false);
    const res = await fetch("/api/lesson/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chapterId: Number(chapterId) }),
    }).catch(() => null);
    if (res?.ok) {
      const body = await res.json();
      setState({
        phase: "ready",
        data: { ...state.data, lesson: body.lesson, validated: body.validated },
      });
      setExerciseIndex(0);
      setCorrectCount(0);
      setMode("exercises");
    } else {
      setRefreshError(true);
    }
    setRefreshing(false);
  }

  async function markDone() {
    setMarking(true);
    setMarkError(false);
    const res = await fetch("/api/chapter/done", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chapterId: Number(chapterId) }),
    }).catch(() => null);
    if (res?.status === 204) {
      router.push("/");
      return;
    }
    setMarking(false);
    setMarkError(true);
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        {mode === "exercises" ? (
          <button
            type="button"
            onClick={() => {
              setMode("lesson");
              setExerciseIndex(0);
              setCorrectCount(0);
            }}
            className="text-sm text-foreground/60 hover:text-foreground"
          >
            ← К уроку
          </button>
        ) : (
          <Link href="/" className="text-sm text-foreground/60 hover:text-foreground">
            ← К программе
          </Link>
        )}

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Открываю урок… Если он ещё не готов, генерация займёт пару минут." />
          </div>
        )}

        {state.phase === "error" && (
          <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{state.message}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white"
            >
              Попробовать ещё раз
            </button>
          </div>
        )}

        {state.phase === "ready" && mode === "finished" && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            <Confetti />
            <div className="flex justify-center">
              <Mascot mood="cheer" size={130} />
            </div>
            <p className="mt-2 font-heading text-4xl font-semibold text-accent">Šaunu!</p>
            <p className="mt-3 text-foreground/70">
              Верно {correctCount} из {exercises.length}
            </p>
            <button
              type="button"
              disabled={marking}
              onClick={() => void markDone()}
              className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-white disabled:opacity-40"
            >
              {marking ? "Отмечаю…" : "Отметить пройденной"}
            </button>
            {markError && (
              <p className="mt-3 text-sm text-danger">
                Не получилось сохранить. Попробуй ещё раз.
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setMode("lesson");
                setExerciseIndex(0);
                setCorrectCount(0);
              }}
              className="mt-4 text-sm text-foreground/60"
            >
              Вернуться к уроку
            </button>
          </div>
        )}

        {state.phase === "ready" && mode === "exercises" && (
          <div className="mt-6">
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/10">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${(exerciseIndex / exercises.length) * 100}%` }}
                />
              </div>
              <span className="text-sm text-foreground/60">
                {exerciseIndex + 1} / {exercises.length}
              </span>
            </div>
            <div className="mt-6 rounded-2xl bg-surface p-6 shadow-sm">
              {exercises[exerciseIndex].type === "choice" ? (
                <ChoiceExercise
                  key={exerciseIndex}
                  exercise={exercises[exerciseIndex]}
                  onNext={finishExercise}
                />
              ) : (
                <AssembleExercise
                  key={exerciseIndex}
                  exercise={exercises[exerciseIndex]}
                  onNext={finishExercise}
                />
              )}
            </div>
          </div>
        )}

        {state.phase === "ready" && mode === "lesson" && (
          <>
            <header className="mt-4 mb-6">
              <p className="text-sm font-medium tracking-wide text-accent uppercase">
                Урок
              </p>
              <h1 className="mt-1 font-heading text-3xl font-semibold">
                {state.data.chapter.title}
              </h1>
              {!state.data.validated && (
                <p className="mt-2 text-sm text-foreground/50">
                  Урок не прошёл автопроверку литовского — возможны неточности.
                </p>
              )}
            </header>

            <section className="lesson-theory rounded-2xl bg-surface p-6 shadow-sm">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {state.data.lesson.grammar}
              </ReactMarkdown>
            </section>

            <section className="mt-6">
              <h2 className="mb-3 font-heading text-xl font-semibold">Слова</h2>
              <ul className="space-y-3">
                {state.data.lesson.vocab.map((word) => (
                  <li key={word.lt} className="rounded-2xl bg-surface p-4 shadow-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2">
                        <AudioButton
                          wordId={wordIds[word.lt.trim().toLowerCase()]}
                          text={word.lt}
                        />
                        <span className="font-heading text-lg font-semibold">
                          {word.lt}
                        </span>
                      </span>
                      <span className="text-foreground/70">{word.ru}</span>
                    </div>
                    <p className="mt-1 text-sm text-foreground/60 italic">
                      {word.example}
                    </p>
                  </li>
                ))}
              </ul>
            </section>

            <button
              type="button"
              onClick={() => {
                setExerciseIndex(0);
                setCorrectCount(0);
                setMode("exercises");
              }}
              disabled={exercises.length === 0}
              className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-white disabled:opacity-40"
            >
              К упражнениям
            </button>
            {state.data.chapter.status === "done" && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void refreshExercises()}
                className="mt-3 w-full rounded-xl border border-accent/40 bg-surface px-4 py-3 font-medium text-accent disabled:opacity-50"
              >
                {refreshing
                  ? "Готовлю новые упражнения… это пара минут"
                  : "Повторить с новыми упражнениями"}
              </button>
            )}
            {refreshError && (
              <p className="mt-2 text-sm text-danger">
                Не удалось сгенерировать новый набор. Попробуй ещё раз.
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
