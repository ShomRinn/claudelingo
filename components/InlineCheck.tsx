"use client";

import { useMemo, useState } from "react";
import type { CheckItem, ChoiceCheck, MatchCheck } from "@/lib/lesson";
import { playCorrectSound } from "@/lib/sound";

/**
 * Мини-проверки внутри теории урока: вопросы с объяснением «почему так»
 * и «соедини пары» на весь набор соответствий. Самоконтроль — без
 * логирования ошибок и блокировок.
 */
export default function InlineCheck({ items }: { items: CheckItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className="mt-4 space-y-3">
      {items.map((item, i) =>
        item.type === "match" ? (
          <MatchCheckView key={i} check={item} />
        ) : (
          <ChoiceCheckView key={i} check={item} />
        ),
      )}
    </div>
  );
}

function ChoiceCheckView({ check }: { check: ChoiceCheck }) {
  const [picked, setPicked] = useState<number | null>(null);
  const done = picked !== null;
  const correct = done && picked === check.correct;

  function optionClasses(i: number): string {
    const base = "w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors";
    if (!done) return `${base} border-foreground/15 bg-surface hover:border-foreground/30`;
    if (i === check.correct) return `${base} anim-pop border-success bg-success/10 text-success`;
    if (i === picked) return `${base} anim-shake border-danger bg-danger/10 text-danger`;
    return `${base} border-foreground/10 opacity-50`;
  }

  return (
    <div className="rounded-xl border border-accent/25 bg-accent/5 p-4">
      <p className="text-sm font-medium">🤔 {check.question}</p>
      <div className="mt-2 grid gap-1.5">
        {check.options.map((option, i) => (
          <button
            key={i}
            type="button"
            disabled={done}
            onClick={() => {
              setPicked(i);
              if (i === check.correct) playCorrectSound();
            }}
            className={optionClasses(i)}
          >
            {option}
          </button>
        ))}
      </div>
      {done && (
        <div className="anim-pop mt-2">
          <p className={`text-sm font-medium ${correct ? "text-success" : "text-danger"}`}>
            {correct ? "Точно!" : "Не совсем."}
          </p>
          {check.explain && (
            <p className="mt-1 text-sm text-foreground/80">{check.explain}</p>
          )}
        </div>
      )}
    </div>
  );
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Соединение пар: тап слева, тап справа; верно — фиксируется, нет — трясётся. */
function MatchCheckView({ check }: { check: MatchCheck }) {
  const lefts = useMemo(() => shuffled(check.pairs.map((p) => p.left)), [check.pairs]);
  const rights = useMemo(() => shuffled(check.pairs.map((p) => p.right)), [check.pairs]);
  const rightOf = useMemo(
    () => new Map(check.pairs.map((p) => [p.left, p.right])),
    [check.pairs],
  );
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set()); // ключи left
  const [wrong, setWrong] = useState<[string, string] | null>(null);
  const doneAll = matched.size === check.pairs.length;

  function tapLeft(value: string) {
    if (matched.has(value)) return;
    setWrong(null);
    setSelectedLeft((prev) => (prev === value ? null : value));
  }

  function tapRight(value: string) {
    if (!selectedLeft) return;
    if ([...matched].some((l) => rightOf.get(l) === value)) return;
    setWrong(null);
    if (rightOf.get(selectedLeft) === value) {
      setMatched((prev) => new Set([...prev, selectedLeft]));
      setSelectedLeft(null);
    } else {
      setWrong([selectedLeft, value]);
      setSelectedLeft(null);
    }
  }

  function leftClasses(value: string): string {
    const base = "w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors";
    if (matched.has(value)) return `${base} border-success/40 bg-success/10 text-success opacity-70`;
    if (wrong?.[0] === value) return `${base} anim-shake border-danger bg-danger/10 text-danger`;
    if (selectedLeft === value) return `${base} border-accent bg-accent/10 font-medium`;
    return `${base} border-foreground/15 bg-surface hover:border-foreground/30`;
  }

  function rightClasses(value: string): string {
    const base = "w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors";
    if ([...matched].some((l) => rightOf.get(l) === value)) {
      return `${base} border-success/40 bg-success/10 text-success opacity-70`;
    }
    if (wrong?.[1] === value) return `${base} anim-shake border-danger bg-danger/10 text-danger`;
    return `${base} border-foreground/15 bg-surface hover:border-foreground/30`;
  }

  return (
    <div className="rounded-xl border border-accent/25 bg-accent/5 p-4">
      <p className="text-sm font-medium">🧩 {check.instruction}</p>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <div className="space-y-1.5">
          {lefts.map((value) => (
            <button key={value} type="button" onClick={() => tapLeft(value)} className={leftClasses(value)}>
              {value}
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          {rights.map((value) => (
            <button key={value} type="button" onClick={() => tapRight(value)} className={rightClasses(value)}>
              {value}
            </button>
          ))}
        </div>
      </div>
      {doneAll && (
        <p className="anim-pop mt-2 text-sm font-medium text-success">Все пары на месте!</p>
      )}
    </div>
  );
}
