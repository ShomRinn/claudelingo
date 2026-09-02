"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import WhyButton from "@/components/WhyButton";
import { diffLetters, type TypedVerdict } from "@/lib/answer";
import { checkDrillAnswer, type DrillSeries } from "@/lib/morph/drill";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; series: DrillSeries | null };

const VERDICT_TEXT: Record<TypedVerdict, { text: string; classes: string }> = {
  correct: { text: "Точно!", classes: "text-success" },
  typo: { text: "Почти верно — опечатка", classes: "text-accent" },
  "diacritic-warning": { text: "Засчитано, но следи за диакритикой", classes: "text-accent" },
  wrong: { text: "Неверно", classes: "text-danger" },
};

export default function DrillPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [verdict, setVerdict] = useState<TypedVerdict | null>(null);
  const [counts, setCounts] = useState({ correct: 0, almost: 0, wrong: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/exercise/drill?length=8").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось собрать тренировку." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", series: body.series ?? null });
    setIndex(0);
    setInput("");
    setVerdict(null);
    setCounts({ correct: 0, almost: 0, wrong: 0 });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const series = state.phase === "ready" ? state.series : null;
  const item = series && index < series.items.length ? series.items[index] : null;
  const done = series !== null && series.items.length > 0 && index >= series.items.length;

  useEffect(() => {
    if (item) inputRef.current?.focus();
  }, [item]);

  function check() {
    if (!item || verdict !== null || input.trim().length === 0) return;
    const v = checkDrillAnswer(input, item);
    setVerdict(v);
    if (v === "correct") setCounts((c) => ({ ...c, correct: c.correct + 1 }));
    else if (v === "wrong") {
      setCounts((c) => ({ ...c, wrong: c.wrong + 1 }));
      // промах — в «Работу над ошибками»
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: item.wordId,
          kind: "morph",
          source: "drill",
          payload: {
            lemma: item.lemma,
            ru: item.ru,
            targetKey: item.targetKey,
            question: series!.template.lt,
            correct: item.expected,
            answered: input.trim(),
          },
        }),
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
          {series && !done && (
            <span className="text-sm text-foreground/70">
              {index + 1} из {series.items.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">Материал: все существительные твоего словаря.</p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю тренировку…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && series === null && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Пока не из чего собрать</p>
            <p className="mt-2 text-sm text-foreground/70">
              Нужно хотя бы три существительных с заполненными формами. Зайди в
              «Слова» и нажми «Заполнить формы».
            </p>
            <Link
              href="/vocab"
              className="mt-6 inline-block rounded-xl bg-accent px-5 py-3 font-medium text-accent-ink"
            >
              К словам
            </Link>
          </div>
        )}

        {done && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            {counts.wrong === 0 && <Confetti />}
            <div className="flex justify-center">
              <Mascot mood={counts.wrong === 0 ? "cheer" : "happy"} size={110} />
            </div>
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
            <button
              type="button"
              onClick={() => {
                setState({ phase: "loading" });
                started.current = false;
                void load();
              }}
              className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Новая серия
            </button>
          </div>
        )}

        {series && item && (
          <div key={index} className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm">
            <p className="text-sm text-foreground/70">
              Одна форма подряд · {series.caseLabel}
            </p>
            <p className="mt-4 font-heading text-2xl font-semibold">
              {series.template.lt}
            </p>
            <p className="mt-1 text-sm text-foreground/70">{series.template.ru}</p>
            <p className="mt-5 text-lg">
              <span className="font-medium">{item.lemma}</span>
              <span className="text-foreground/70"> ({item.ru})</span>
              {item.plural && <span className="ml-2 text-sm text-accent">мн. ч.</span>}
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
              placeholder="полная форма…"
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
                    {diffLetters(input, item.expected).map((op, i) => {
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
                  {series.template.lt.replace("___", item.expected)}
                </p>
                {verdict === "wrong" && (
                  <WhyButton
                    lemma={item.lemma}
                    form={item.expected}
                    hint={`${series.template.lt} · ${series.caseLabel}`}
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
