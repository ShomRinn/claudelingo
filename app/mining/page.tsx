"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import InputTask from "@/components/InputTask";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import { checkTyped } from "@/lib/answer";
import { blankWord } from "@/lib/wordCloze";

type Card = { id: number; book_id: number; lt: string; ru: string; target: string };

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; cards: Card[] };

export default function MiningPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [counts, setCounts] = useState({ ok: 0, wrong: 0 });
  const [mining, setMining] = useState(false);
  const [miningError, setMiningError] = useState<string | null>(null);
  const [part, setPart] = useState(1);

  const load = useCallback(async () => {
    const res = await fetch("/api/mining").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить карточки." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", cards: body.cards ?? [] });
    setIndex(0);
    setCounts({ ok: 0, wrong: 0 });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function mineMore() {
    if (mining) return;
    setMining(true);
    setMiningError(null);
    const res = await fetch("/api/mining", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ part }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    if (!res?.ok) {
      setMiningError(body?.error ?? "Не удалось добыть предложения.");
    } else {
      setState({ phase: "ready", cards: body.cards ?? [] });
      setIndex(0);
      setCounts({ ok: 0, wrong: 0 });
      setPart((p) => p + 1); // следующий заход — глубже в книгу
    }
    setMining(false);
  }

  const cards = state.phase === "ready" ? state.cards : [];
  const card = index < cards.length ? cards[index] : null;
  const done = state.phase === "ready" && cards.length > 0 && index >= cards.length;
  const blanked = card ? blankWord(card.lt, card.target) : null;

  function next(ok: boolean) {
    if (!card) return;
    if (ok) setCounts((c) => ({ ...c, ok: c.ok + 1 }));
    else {
      setCounts((c) => ({ ...c, wrong: c.wrong + 1 }));
      // промах — в «Работу над ошибками»
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "lexical",
          source: "mining",
          payload: { question: card.lt, ru: card.ru, correct: card.target },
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
          {cards.length > 0 && !done && (
            <span className="text-sm text-foreground/70">
              {index + 1} из {cards.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">
          Материал: предложения из учебника, где новое для тебя ровно одно слово.
        </p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Загружаю добытые предложения…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && cards.length === 0 && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Пока ничего не добыто</p>
            <p className="mt-2 text-sm text-foreground/70">
              Я пройдусь по текстовому слою учебника и найду предложения, где тебе
              незнакомо ровно одно слово.
            </p>
            <button
              type="button"
              disabled={mining}
              onClick={() => void mineMore()}
              className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
            >
              {mining ? "Копаю учебник… это около минуты" : "⛏ Добыть предложения"}
            </button>
            {miningError && <p className="mt-3 text-sm text-danger">{miningError}</p>}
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
              disabled={mining}
              onClick={() => void mineMore()}
              className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
            >
              {mining ? "Копаю учебник…" : "⛏ Добыть ещё"}
            </button>
            {miningError && <p className="mt-3 text-sm text-danger">{miningError}</p>}
            <button
              type="button"
              onClick={() => {
                setIndex(0);
                setCounts({ ok: 0, wrong: 0 });
              }}
              className="mt-3 text-sm text-foreground/70"
            >
              Пройти эти ещё раз
            </button>
          </div>
        )}

        {card && (
          <div key={card.id} className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm">
            <InputTask
              header="Из учебника · впиши пропущенное слово"
              prompt={
                <div>
                  <p className="font-heading text-2xl font-semibold">
                    {blanked?.sentence ?? card.lt}
                  </p>
                  <p className="mt-1 text-sm text-foreground/70">{card.ru}</p>
                </div>
              }
              placeholder="слово…"
              check={(input) => checkTyped(input, card.target)}
              correctDisplay={card.target}
              onNext={(v) => next(v !== "wrong")}
            />
          </div>
        )}
      </div>
    </main>
  );
}
