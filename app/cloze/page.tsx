"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import WhyButton from "@/components/WhyButton";
import { diffLetters, type TypedVerdict } from "@/lib/answer";
import { checkClozeAnswer, type ClozeTask } from "@/lib/morph/cloze";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; tasks: ClozeTask[] };

const VERDICT_TEXT: Record<TypedVerdict, { text: string; classes: string }> = {
  correct: { text: "Точно!", classes: "text-success" },
  typo: { text: "Почти верно — опечатка", classes: "text-accent" },
  "diacritic-warning": { text: "Засчитано, но следи за диакритикой", classes: "text-accent" },
  wrong: { text: "Неверно", classes: "text-danger" },
};

export default function ClozePage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState("");
  const [verdict, setVerdict] = useState<TypedVerdict | null>(null);
  const [counts, setCounts] = useState({ correct: 0, almost: 0, wrong: 0 });
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/exercise/cloze?count=10").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось собрать тренировку." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", tasks: body.tasks ?? [] });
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

  const tasks = state.phase === "ready" ? state.tasks : [];
  const task = index < tasks.length ? tasks[index] : null;
  const done = state.phase === "ready" && tasks.length > 0 && index >= tasks.length;

  useEffect(() => {
    if (task) inputRef.current?.focus();
  }, [task]);

  function check() {
    if (!task || verdict !== null || input.trim().length === 0) return;
    const v = checkClozeAnswer(input, task);
    setVerdict(v);
    if (v === "correct") setCounts((c) => ({ ...c, correct: c.correct + 1 }));
    else if (v === "wrong") {
      setCounts((c) => ({ ...c, wrong: c.wrong + 1 }));
      // промах по управлению — в «Работу над ошибками»
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: task.wordId,
          kind: "morph",
          source: "cloze",
          payload: {
            lemma: task.lemma,
            ru: task.ru,
            question: `${task.template.lt} (${task.template.governor})`,
            correct: task.expected,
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
          {state.phase === "ready" && tasks.length > 0 && !done && (
            <span className="text-sm text-foreground/70">
              {index + 1} из {tasks.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">Материал: все существительные твоего словаря.</p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю конструкции…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && tasks.length === 0 && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Пока не из чего собрать</p>
            <p className="mt-2 text-sm text-foreground/70">
              Задания появятся, когда в программе будут пройдены нужные падежи и формы — пройди следующие главы и возвращайся.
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
              Ещё раз
            </button>
          </div>
        )}

        {task && (
          <div key={index} className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm">
            <p className="text-sm text-foreground/70">
              Управление · <span className="font-medium text-accent">{task.template.governor}</span>
            </p>
            <p className="mt-4 font-heading text-2xl font-semibold">{task.template.lt}</p>
            <p className="mt-1 text-sm text-foreground/70">{task.template.ru}</p>
            <p className="mt-5 text-lg">
              <span className="font-medium">{task.lemma}</span>
              <span className="text-foreground/70"> ({task.ru})</span>
              {task.plural && <span className="ml-2 text-sm text-accent">мн. ч.</span>}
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
              placeholder="форма…"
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
                  {task.template.lt.replace("___", task.expected)}
                </p>
                {verdict === "wrong" && (
                  <WhyButton
                    lemma={task.lemma}
                    form={task.expected}
                    hint={`${task.template.lt} (${task.template.governor})`}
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
