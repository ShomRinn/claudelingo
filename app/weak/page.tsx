"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import InputTask from "@/components/InputTask";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import { checkLtAnswer } from "@/lib/typedReview";
import type { WeakWord } from "@/lib/weakSpots";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; words: WeakWord[] };

export default function WeakPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [counts, setCounts] = useState({ ok: 0, wrong: 0 });
  /** пиявка: сначала особый экран, тренировка — по кнопке */
  const [leechRevealed, setLeechRevealed] = useState(false);
  const [mnemonic, setMnemonic] = useState<string | null>(null);
  const [mnemonicBusy, setMnemonicBusy] = useState(false);
  const [postponing, setPostponing] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/weak?limit=10").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось собрать слабые места." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", words: body.words ?? [] });
    setIndex(0);
    setCounts({ ok: 0, wrong: 0 });
    setLeechRevealed(false);
    setMnemonic(null);
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const words = state.phase === "ready" ? state.words : [];
  const word = index < words.length ? words[index] : null;
  const done = state.phase === "ready" && words.length > 0 && index >= words.length;

  function next(ok: boolean | null) {
    if (!word) return;
    if (ok === true) setCounts((c) => ({ ...c, ok: c.ok + 1 }));
    if (ok === false) {
      setCounts((c) => ({ ...c, wrong: c.wrong + 1 }));
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: word.id,
          kind: "lexical",
          source: "weak",
          payload: { lemma: word.lemma, ru: word.ru },
        }),
      }).catch(() => null);
    }
    setIndex((i) => i + 1);
    setLeechRevealed(false);
    setMnemonic(null);
  }

  async function fetchMnemonic() {
    if (!word || mnemonicBusy) return;
    setMnemonicBusy(true);
    const res = await fetch("/api/leech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordId: word.id, action: "mnemonic" }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setMnemonic(res?.ok ? (body?.mnemonic ?? null) : "Мнемоника сейчас недоступна.");
    setMnemonicBusy(false);
  }

  async function postpone() {
    if (!word || postponing) return;
    setPostponing(true);
    await fetch("/api/leech", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordId: word.id, action: "postpone", days: 7 }),
    }).catch(() => null);
    setPostponing(false);
    next(null); // отложено — без оценки
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          {words.length > 0 && !done && (
            <span className="text-sm text-foreground/70">
              {index + 1} из {words.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">
          Материал: недавние ошибки и самые шаткие слова словаря.
        </p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Ищу слабые места…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && words.length === 0 && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="cheer" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Слабых мест нет!</p>
            <p className="mt-2 text-sm text-foreground/70">
              Ошибок не накопилось, слова держатся уверенно. Загляни после занятий.
            </p>
          </div>
        )}

        {done && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            {counts.wrong === 0 && <Confetti />}
            <div className="flex justify-center">
              <Mascot mood={counts.wrong === 0 ? "cheer" : "happy"} size={110} />
            </div>
            <p className="mt-2 font-heading text-2xl font-semibold text-success">
              Верно {counts.ok} из {counts.ok + counts.wrong}
            </p>
            <button
              type="button"
              onClick={() => {
                setState({ phase: "loading" });
                started.current = false;
                void load();
              }}
              className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Ещё раз
            </button>
          </div>
        )}

        {word && word.leech && !leechRevealed && (
          <div className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm">
            <p className="text-sm font-medium tracking-wide text-danger uppercase">
              🩸 Пиявка · {word.lapses} провалов
            </p>
            <p className="mt-4 font-heading text-3xl font-semibold">{word.lemma}</p>
            <p className="mt-1 text-foreground/70">{word.ru}</p>
            {mnemonic && (
              <div className="mt-4 rounded-xl bg-accent/10 p-4 text-left text-sm text-foreground/80">
                {mnemonic}
              </div>
            )}
            <div className="mt-6 space-y-2">
              {!mnemonic && (
                <button
                  type="button"
                  disabled={mnemonicBusy}
                  onClick={() => void fetchMnemonic()}
                  className="w-full rounded-xl border border-accent/40 bg-surface px-4 py-3 font-medium text-accent disabled:opacity-50"
                >
                  {mnemonicBusy ? "Придумываю мнемонику…" : "💡 Мнемоника"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setLeechRevealed(true)}
                className="w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
              >
                Тренировать
              </button>
              <button
                type="button"
                disabled={postponing}
                onClick={() => void postpone()}
                className="w-full rounded-xl bg-foreground/5 px-4 py-3 text-sm font-medium text-foreground/70 hover:bg-foreground/10 disabled:opacity-50"
              >
                {postponing ? "Откладываю…" : "Отложить на 7 дней"}
              </button>
            </div>
          </div>
        )}

        {word && (!word.leech || leechRevealed) && (
          <div key={word.id} className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm">
            <InputTask
              header={word.leech ? "Пиявка · впиши по-литовски" : "Впиши по-литовски"}
              prompt={<p className="font-heading text-3xl font-semibold">{word.ru}</p>}
              placeholder="žodis…"
              check={(input) => checkLtAnswer(input, word.lemma)}
              correctDisplay={word.lemma}
              onNext={(v) => next(v !== "wrong")}
            />
          </div>
        )}
      </div>
    </main>
  );
}
