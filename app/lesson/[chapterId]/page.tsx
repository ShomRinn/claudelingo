"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Spinner from "@/components/Spinner";
import type { LessonContent } from "@/lib/lesson";

type LessonResponse = {
  lesson: LessonContent;
  validated: boolean;
  cached: boolean;
  chapter: { id: number; title: string };
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: LessonResponse };

export default function LessonPage(props: PageProps<"/lesson/[chapterId]">) {
  const { chapterId } = use(props.params);
  const [state, setState] = useState<State>({ phase: "loading" });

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
  }, [chapterId]);

  // guard от двойного вызова эффекта (StrictMode): повторный POST запустил бы
  // вторую генерацию урока параллельно
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <Link href="/" className="text-sm text-foreground/60 hover:text-foreground">
          ← К программе
        </Link>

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

        {state.phase === "ready" && (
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
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-heading text-lg font-semibold">
                        {word.lt}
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
              onClick={() => console.log("exercises: step 17")}
              className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-white"
            >
              К упражнениям
            </button>
          </>
        )}
      </div>
    </main>
  );
}
