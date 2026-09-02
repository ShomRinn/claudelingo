"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import { diffLetters, type TypedVerdict } from "@/lib/answer";
import type { DictationItem } from "@/lib/dictation";
import { checkRecall, type RecallResult } from "@/lib/recall";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type ClientSettings,
} from "@/lib/clientSettings";

type Phrase = Extract<DictationItem, { kind: "phrase" }>;

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; items: Phrase[]; dictionary: string[] };

const VERDICT_TEXT: Record<TypedVerdict, { text: string; classes: string }> = {
  correct: { text: "Точно!", classes: "text-success" },
  typo: { text: "Почти верно — опечатка", classes: "text-accent" },
  "diacritic-warning": { text: "Засчитано, но следи за диакритикой", classes: "text-accent" },
  wrong: { text: "Неверно", classes: "text-danger" },
};

const DURATIONS = [3, 4, 5];

export default function RecallPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_SETTINGS);
  const [index, setIndex] = useState(0);
  const [showing, setShowing] = useState(true);
  const [barGone, setBarGone] = useState(false);
  const [input, setInput] = useState("");
  const [result, setResult] = useState<RecallResult | null>(null);
  const [counts, setCounts] = useState({ correct: 0, almost: 0, wrong: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // setState синхронный из localStorage — каскадных рендеров нет
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(loadSettings());
  }, []);

  function updateSettings(patch: Partial<ClientSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  }

  const load = useCallback(async () => {
    const res = await fetch("/api/dictation?kind=phrases").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить фразы." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", items: body.items, dictionary: body.dictionary });
    setIndex(0);
    setShowing(true);
    setBarGone(false);
    setCounts({ correct: 0, almost: 0, wrong: 0 });
    setInput("");
    setResult(null);
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const items = state.phase === "ready" ? state.items : [];
  const item = index < items.length ? items[index] : null;
  const done = state.phase === "ready" && items.length > 0 && index >= items.length;

  // фаза показа: озвучка (только из кэша) + таймер скрытия + анимация полоски
  useEffect(() => {
    if (!item || !showing) return;
    if (item.audioUrl) {
      new Audio(item.audioUrl).play().catch(() => {
        // автоплей до первого клика заблокирован — не страшно
      });
    }
    const bar = requestAnimationFrame(() => setBarGone(true));
    const timer = setTimeout(() => setShowing(false), settings.recallSeconds * 1000);
    return () => {
      cancelAnimationFrame(bar);
      clearTimeout(timer);
    };
  }, [item, showing, settings.recallSeconds]);

  useEffect(() => {
    if (!showing) inputRef.current?.focus();
  }, [showing]);

  function check() {
    if (state.phase !== "ready" || !item || result !== null) return;
    if (input.trim().length === 0) return;
    const r = checkRecall(input, item.lt, { dictionary: state.dictionary });
    setResult(r);
    if (r.verdict === "correct") setCounts((c) => ({ ...c, correct: c.correct + 1 }));
    else if (r.verdict === "wrong") {
      setCounts((c) => ({ ...c, wrong: c.wrong + 1 }));
      // промах — в «Работу над ошибками»
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "lexical",
          source: "recall",
          payload: { question: item.lt, ru: item.ru, answered: input },
        }),
      }).catch(() => null);
    } else setCounts((c) => ({ ...c, almost: c.almost + 1 }));
  }

  function next() {
    setIndex((i) => i + 1);
    setShowing(true);
    setBarGone(false);
    setInput("");
    setResult(null);
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          {state.phase === "ready" && items.length > 0 && !done && (
            <span className="flex items-center gap-3">
              <span className="text-sm text-foreground/70">
                {index + 1} из {items.length}
              </span>
              <span
                className="flex items-center gap-1"
                title="Сколько секунд фраза видна перед скрытием"
              >
                {DURATIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => updateSettings({ recallSeconds: s })}
                    className={`rounded-full px-3 py-2 text-xs font-medium transition-colors ${
                      settings.recallSeconds === s
                        ? "bg-accent text-accent-ink"
                        : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10"
                    }`}
                  >
                    {s}с
                  </button>
                ))}
              </span>
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">Материал: фразы пройденных глав.</p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю фразы…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && items.length === 0 && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Пока нечего вспоминать</p>
            <p className="mt-2 text-sm text-foreground/70">
              Фразы берутся из пройденных глав. Заверши первую главу — и возвращайся.
            </p>
          </div>
        )}

        {done && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            <Confetti />
            <div className="flex justify-center">
              <Mascot mood={counts.wrong === 0 ? "cheer" : "happy"} size={110} />
            </div>
            <p className="mt-2 font-heading text-3xl font-semibold text-success">
              Все фразы пройдены!
            </p>
            <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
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
                void load();
              }}
              className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Ещё раз
            </button>
          </div>
        )}

        {item && showing && (
          <div
            key={`show-${index}`}
            className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm"
          >
            <p className="text-sm text-foreground/70">Запомни фразу</p>
            <p className="mt-6 font-heading text-2xl font-semibold">{item.lt}</p>
            <p className="mt-2 text-sm text-foreground/70">{item.ru}</p>
            <div className="mt-8 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
              <div
                className="h-full rounded-full bg-accent"
                style={{
                  width: barGone ? "0%" : "100%",
                  transition: barGone
                    ? `width ${settings.recallSeconds}s linear`
                    : "none",
                }}
              />
            </div>
          </div>
        )}

        {item && !showing && (
          <div
            key={`type-${index}`}
            className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm"
          >
            <p className="text-sm text-foreground/70">Теперь напиши её по памяти</p>
            <input
              ref={inputRef}
              type="text"
              value={input}
              disabled={result !== null}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (result === null ? check : next)();
              }}
              placeholder="visa frazė…"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="mt-5 w-full rounded-lg border border-foreground/15 bg-background px-4 py-3 text-center outline-none focus:border-accent"
            />
            {result === null ? (
              <button
                type="button"
                disabled={input.trim().length === 0}
                onClick={check}
                className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
              >
                Проверить
              </button>
            ) : (
              <div className="mt-4">
                <p className={`font-medium ${VERDICT_TEXT[result.verdict].classes}`}>
                  {VERDICT_TEXT[result.verdict].text}
                </p>
                <p className="mt-3 flex flex-wrap justify-center gap-x-2 gap-y-1 font-mono text-lg">
                  {result.words.map((w, i) => {
                    if (w.expected === null)
                      return (
                        <span key={i} className="rounded bg-danger/15 px-1 text-danger/60 line-through">
                          {w.answer}
                        </span>
                      );
                    if (w.answer === null)
                      return (
                        <span key={i} className="rounded bg-accent/20 px-1 text-accent">
                          {w.expected}
                        </span>
                      );
                    if (w.verdict === "correct") return <span key={i}>{w.expected}</span>;
                    return (
                      <span key={i} className="rounded bg-foreground/5 px-1">
                        {diffLetters(w.answer, w.expected).map((op, k) => {
                          if (op.type === "same") return <span key={k}>{op.char}</span>;
                          if (op.type === "sub")
                            return (
                              <span key={k} className="rounded bg-danger/15 px-0.5 text-danger">
                                {op.expected}
                              </span>
                            );
                          if (op.type === "missing")
                            return (
                              <span key={k} className="rounded bg-accent/20 px-0.5 text-accent">
                                {op.expected}
                              </span>
                            );
                          return (
                            <span
                              key={k}
                              className="rounded bg-danger/15 px-0.5 text-danger/60 line-through"
                            >
                              {op.answer}
                            </span>
                          );
                        })}
                      </span>
                    );
                  })}
                </p>
                <p className="mt-2 text-sm text-foreground/70">
                  Фраза целиком: <span className="font-medium text-foreground">{item.lt}</span>
                  <span className="text-foreground/70"> — {item.ru}</span>
                </p>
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
