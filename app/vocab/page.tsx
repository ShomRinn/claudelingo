"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import type { SrsRating } from "@/lib/srs";
import {
  advanceSession,
  createSession,
  currentItem,
  isDone,
  remainingCount,
  type Session,
} from "@/lib/session";

type VocabWord = {
  id: number;
  lemma: string;
  ru: string;
  example: string | null;
};

type VocabStats = {
  total: number;
  learned: number;
  inProgress: number;
  due: number;
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; session: Session<VocabWord>; stats: VocabStats };

const RATING_BUTTONS: { rating: SrsRating; label: string; classes: string }[] = [
  { rating: "again", label: "Снова", classes: "border-danger text-danger" },
  { rating: "hard", label: "Трудно", classes: "border-accent text-accent" },
  { rating: "good", label: "Хорошо", classes: "border-success text-success" },
  { rating: "easy", label: "Легко", classes: "border-foreground/40 text-foreground/70" },
];

export default function VocabPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [flipped, setFlipped] = useState(false);
  const [fading, setFading] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/vocab?due=1").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить словарь." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", session: createSession(body.words), stats: body.stats });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function submitRating(rating: SrsRating) {
    if (state.phase !== "ready" || busy) return;
    const word = currentItem(state.session);
    if (!word) return;
    setBusy(true);
    const res = await fetch("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordId: word.id, rating }),
    }).catch(() => null);
    if (!res?.ok) {
      setBusy(false);
      setState({ phase: "error", message: "Не удалось сохранить ответ. Обнови страницу." });
      return;
    }
    if (rating === "again") {
      // промах — в очередь ошибок; не блокируем сессию
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: word.id,
          kind: "lexical",
          source: "flashcard",
          payload: { lemma: word.lemma, ru: word.ru, example: word.example },
        }),
      }).catch(() => null);
    }
    // fade: гасим карточку, меняем, проявляем следующую;
    // «Снова» возвращает карточку в очередь этой же сессии (lib/session)
    setFading(true);
    setTimeout(() => {
      const next = advanceSession(state.session, rating);
      if (isDone(next)) {
        started.current = false;
        setState({ phase: "loading" });
        void load();
      } else {
        setState({ ...state, session: next });
      }
      setFlipped(false);
      setFading(false);
      setBusy(false);
    }, 200);
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-sm text-foreground/60 hover:text-foreground">
            ← К программе
          </Link>
          {state.phase === "ready" && !isDone(state.session) && (
            <span className="text-sm text-foreground/60">
              на повторение: {remainingCount(state.session)}
            </span>
          )}
        </div>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Загружаю словарь…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && isDone(state.session) && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <p className="font-heading text-3xl font-semibold text-success">
              Всё повторено!
            </p>
            <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
              <div>
                <dt className="text-sm text-foreground/50">всего</dt>
                <dd className="font-heading text-2xl font-semibold">
                  {state.stats.total}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/50">выучено</dt>
                <dd className="font-heading text-2xl font-semibold text-success">
                  {state.stats.learned}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/50">в работе</dt>
                <dd className="font-heading text-2xl font-semibold text-accent">
                  {state.stats.inProgress}
                </dd>
              </div>
            </dl>
          </div>
        )}

        {state.phase === "ready" && currentItem(state.session) && (
          <div
            className={`mt-6 transition-opacity duration-200 ${
              fading ? "opacity-0" : "opacity-100"
            }`}
          >
            <button
              type="button"
              onClick={() => setFlipped(true)}
              className="flex min-h-56 w-full flex-col items-center justify-center rounded-2xl bg-surface p-8 text-center shadow-sm"
            >
              <span className="font-heading text-4xl font-semibold">
                {currentItem(state.session)!.lemma}
              </span>
              {flipped ? (
                <>
                  <span className="mt-4 text-xl text-foreground/80">
                    {currentItem(state.session)!.ru}
                  </span>
                  {currentItem(state.session)!.example && (
                    <span className="mt-2 text-sm text-foreground/60 italic">
                      {currentItem(state.session)!.example}
                    </span>
                  )}
                </>
              ) : (
                <span className="mt-4 text-sm text-foreground/40">
                  тапни, чтобы увидеть перевод
                </span>
              )}
            </button>

            {flipped && (
              <div className="mt-4 grid grid-cols-4 gap-2">
                {RATING_BUTTONS.map(({ rating, label, classes }) => (
                  <button
                    key={rating}
                    type="button"
                    disabled={busy}
                    onClick={() => void submitRating(rating)}
                    className={`rounded-xl border bg-surface px-2 py-3 text-sm font-medium disabled:opacity-40 ${classes}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
