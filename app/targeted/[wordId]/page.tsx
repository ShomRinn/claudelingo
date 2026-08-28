"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import WhyButton from "@/components/WhyButton";
import { diffLetters, type TypedVerdict } from "@/lib/answer";
import { buildTargetedSeries } from "@/lib/morph/targeted";
import { checkTransformAnswer, type TransformTask } from "@/lib/morph/transform";
import { CASE_LABELS, CASES, type CaseKey } from "@/lib/morph/types";
import type { FormWord } from "@/lib/morph/generate";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "empty"; lemma: string }
  | { phase: "ready"; word: FormWord; tasks: TransformTask[]; weakCases: CaseKey[] };

const VERDICT_TEXT: Record<TypedVerdict, { text: string; classes: string }> = {
  correct: { text: "Точно!", classes: "text-success" },
  typo: { text: "Почти верно — опечатка", classes: "text-accent" },
  "diacritic-warning": { text: "Засчитано, но следи за диакритикой", classes: "text-accent" },
  wrong: { text: "Неверно", classes: "text-danger" },
};

export default function TargetedPage({
  params,
  searchParams,
}: {
  params: Promise<{ wordId: string }>;
  searchParams: Promise<{ weak?: string; mid?: string }>;
}) {
  const { wordId } = use(params);
  const { weak, mid } = use(searchParams);
  const weakCases = (weak ?? "")
    .split(",")
    .filter((c): c is CaseKey => CASES.includes(c as CaseKey));
  const mistakeIds = (mid ?? "")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);

  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [verdict, setVerdict] = useState<TypedVerdict | null>(null);
  const [counts, setCounts] = useState({ correct: 0, almost: 0, wrong: 0 });
  const clearedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/morph?wordId=${wordId}`).catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить слово." });
      return;
    }
    const { word } = (await res.json()) as { word: FormWord };
    const tasks = buildTargetedSeries(word, weakCases);
    if (tasks.length === 0) {
      setState({ phase: "empty", lemma: word.lemma });
      return;
    }
    setState({ phase: "ready", word, tasks, weakCases });
    setIndex(0);
    setInput("");
    setVerdict(null);
    setCounts({ correct: 0, almost: 0, wrong: 0 });
    clearedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordId, weak]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const ready = state.phase === "ready" ? state : null;
  const task = ready && index < ready.tasks.length ? ready.tasks[index] : null;
  const done = ready !== null && index >= ready.tasks.length;

  useEffect(() => {
    if (task) inputRef.current?.focus();
  }, [task]);

  // дрилл пройден — закрываем породившие его ошибки (внешняя система, ref-гард)
  useEffect(() => {
    if (!done || clearedRef.current || mistakeIds.length === 0) return;
    clearedRef.current = true;
    for (const id of mistakeIds) {
      void fetch("/api/mistake/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      }).catch(() => null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  function check() {
    if (!task || verdict !== null || input.trim().length === 0) return;
    const v = checkTransformAnswer(input, task);
    setVerdict(v);
    if (v === "correct") setCounts((c) => ({ ...c, correct: c.correct + 1 }));
    else if (v === "wrong") setCounts((c) => ({ ...c, wrong: c.wrong + 1 }));
    else setCounts((c) => ({ ...c, almost: c.almost + 1 }));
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
          <Link href="/mistakes" className="text-sm text-foreground/70 hover:text-foreground">
            ← К ошибкам
          </Link>
          {ready && !done && (
            <span className="text-sm text-foreground/70">
              {index + 1} из {ready.tasks.length}
            </span>
          )}
        </div>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю тренировку форм…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "empty" && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">
              У «{state.lemma}» заполнены не все формы
            </p>
            <p className="mt-2 text-sm text-foreground/70">
              Заполни формы на странице «Слова» — и тренировка соберётся.
            </p>
          </div>
        )}

        {done && ready && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            {counts.wrong === 0 && <Confetti />}
            <div className="flex justify-center">
              <Mascot mood={counts.wrong === 0 ? "cheer" : "happy"} size={110} />
            </div>
            <p className="mt-2 font-heading text-2xl font-semibold text-success">
              Все формы «{ready.word.lemma}» пройдены!
            </p>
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
            {mistakeIds.length > 0 && (
              <p className="mt-3 text-sm text-foreground/70">
                Ошибки по этому слову закрыты.
              </p>
            )}
            <Link
              href="/mistakes"
              className="mt-6 inline-block w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              ← К ошибкам
            </Link>
          </div>
        )}

        {ready && task && (
          <div key={index} className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm">
            <p className="text-sm text-foreground/70">
              Формы слова · {ready.word.lemma}
              {ready.weakCases.length > 0 && (
                <span className="text-accent">
                  {" "}
                  (слабое: {ready.weakCases.map((c) => CASE_LABELS[c].split(" ")[0]).join(", ")})
                </span>
              )}
            </p>
            <p className="mt-4 font-heading text-3xl font-semibold">{task.given}</p>
            <p className="mt-1 text-xs text-foreground/70">{task.fromLabel}</p>
            <p className="mt-4 text-sm">
              → <span className="font-medium text-accent">{task.toLabel}</span>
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
              placeholder="нужная форма…"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="mt-4 w-full rounded-lg border border-foreground/15 bg-background px-4 py-3 text-center outline-none focus:border-accent"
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
              <div className="mt-4">
                <p className={`font-medium ${VERDICT_TEXT[verdict].classes}`}>
                  {VERDICT_TEXT[verdict].text}
                </p>
                {verdict !== "correct" && (
                  <p className="mt-2 font-mono text-lg">
                    {diffLetters(input, task.expected).map((op, i) => {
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
                <p className="mt-2 text-sm text-foreground/70">
                  {task.given} → <span className="font-medium text-foreground">{task.expected}</span>
                </p>
                {verdict === "wrong" && (
                  <WhyButton
                    lemma={task.lemma}
                    form={task.expected}
                    hint={task.toLabel}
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
