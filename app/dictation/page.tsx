"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AudioButton from "@/components/AudioButton";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import { damerauLevenshtein, diffLetters, type TypedVerdict } from "@/lib/answer";
import { checkDictation, stripPunctuation, type DictationItem } from "@/lib/dictation";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; items: DictationItem[]; dictionary: string[] };

const VERDICT_TEXT: Record<TypedVerdict, { text: string; classes: string }> = {
  correct: { text: "Точно!", classes: "text-success" },
  typo: { text: "Почти верно — опечатка", classes: "text-accent" },
  "diacritic-warning": { text: "Засчитано, но следи за диакритикой", classes: "text-accent" },
  wrong: { text: "Неверно", classes: "text-danger" },
};

/** Ближайший к вводу вариант эталона (пары «a / b») — для подсветки отличий. */
function closestExpected(item: DictationItem, input: string): string {
  if (item.kind === "phrase") return stripPunctuation(item.lt).replace(/\s+/gu, " ").trim();
  const variants = item.lt
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);
  return variants.reduce((best, v) =>
    damerauLevenshtein(input.toLowerCase(), v.toLowerCase()) <
    damerauLevenshtein(input.toLowerCase(), best.toLowerCase())
      ? v
      : best,
  );
}

export default function DictationPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [verdict, setVerdict] = useState<TypedVerdict | null>(null);
  const [counts, setCounts] = useState({ correct: 0, almost: 0, wrong: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/dictation").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить диктант." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", items: body.items, dictionary: body.dictionary });
    setIndex(0);
    setCounts({ correct: 0, almost: 0, wrong: 0 });
    setInput("");
    setVerdict(null);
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

  // автоозвучка задания: слово — из готового кэша, фраза — через /api/tts
  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    async function play() {
      let url = item!.kind === "word" ? item!.audioUrl : null;
      if (!url) {
        const qs =
          item!.kind === "word"
            ? `wordId=${item!.wordId}`
            : `text=${encodeURIComponent(item!.lt)}`;
        const res = await fetch(`/api/tts?${qs}`).catch(() => null);
        if (!res?.ok || cancelled) return;
        url = (await res.json()).url as string;
      }
      if (cancelled || !url) return;
      new Audio(url).play().catch(() => {
        // автоплей заблокирован до первого клика — есть кнопка повтора
      });
    }
    void play();
    inputRef.current?.focus();
    return () => {
      cancelled = true;
    };
  }, [item]);

  function check() {
    if (state.phase !== "ready" || !item || verdict !== null) return;
    if (input.trim().length === 0) return;
    const v = checkDictation(input, item, { dictionary: state.dictionary });
    setVerdict(v);
    if (v === "correct") setCounts((c) => ({ ...c, correct: c.correct + 1 }));
    else if (v === "wrong") {
      setCounts((c) => ({ ...c, wrong: c.wrong + 1 }));
      // промах — в «Работу над ошибками»; сессию не блокируем
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          item.kind === "word"
            ? {
                wordId: item.wordId,
                kind: "lexical",
                source: "dictation",
                payload: { lemma: item.lt, ru: item.ru, answered: input },
              }
            : {
                kind: "lexical",
                source: "dictation",
                payload: { question: item.lt, ru: item.ru, answered: input },
              },
        ),
      }).catch(() => null);
    } else setCounts((c) => ({ ...c, almost: c.almost + 1 }));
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
          {state.phase === "ready" && items.length > 0 && !done && (
            <span className="text-sm text-foreground/70">
              {index + 1} из {items.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">Материал: слова и фразы пройденных глав.</p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю диктант…" />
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
            <p className="mt-4 font-heading text-2xl font-semibold">Пока нечего диктовать</p>
            <p className="mt-2 text-sm text-foreground/70">
              Диктант собирается из слов и фраз пройденных глав. Заверши первую главу — и
              возвращайся.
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
              Диктант окончен!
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

        {item && (
          <div key={`${index}`} className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm">
            <p className="text-sm text-foreground/70">Напиши, что слышишь</p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <AudioButton
                key={index}
                wordId={item.kind === "word" ? item.wordId : undefined}
                text={item.kind === "phrase" ? item.lt : undefined}
                className="h-14 w-14 text-2xl"
              />
            </div>
            <p className="mt-2 text-xs text-foreground/70">
              {item.kind === "word" ? "слово" : "фраза"} · 🔊 повторить
            </p>
            <input
              ref={inputRef}
              type="text"
              value={input}
              disabled={verdict !== null}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (verdict === null ? check : next)();
              }}
              placeholder="ką girdi…"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="mt-5 w-full rounded-lg border border-foreground/15 bg-background px-4 py-3 text-center outline-none focus:border-accent"
            />
            {verdict === null ? (
              <button
                type="button"
                disabled={input.trim().length === 0}
                onClick={check}
                className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
              >
                Проверить
              </button>
            ) : (
              <div className="mt-4 text-left">
                <p className={`text-center font-medium ${VERDICT_TEXT[verdict].classes}`}>
                  {VERDICT_TEXT[verdict].text}
                </p>
                {verdict !== "correct" && (
                  <p className="mt-2 text-center font-mono text-lg">
                    {diffLetters(
                      item.kind === "phrase" ? stripPunctuation(input) : input,
                      closestExpected(item, input),
                    ).map((op, i) => {
                      if (op.type === "same") return <span key={i}>{op.char}</span>;
                      if (op.type === "sub")
                        return (
                          <span key={i} className="rounded bg-danger/15 px-0.5 text-danger">
                            {op.expected}
                          </span>
                        );
                      if (op.type === "missing")
                        return (
                          <span key={i} className="rounded bg-accent/20 px-0.5 text-accent">
                            {op.expected}
                          </span>
                        );
                      return (
                        <span
                          key={i}
                          className="rounded bg-danger/15 px-0.5 text-danger/60 line-through"
                        >
                          {op.answer}
                        </span>
                      );
                    })}
                  </p>
                )}
                <p className="mt-2 text-center text-sm text-foreground/70">
                  Было продиктовано:{" "}
                  <span className="font-medium text-foreground">{item.lt}</span>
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
