"use client";

import { useState } from "react";
import type { TheoryCheck } from "@/lib/lesson";

/**
 * Мини-проверка понимания внутри теории урока: один тап — сразу видно,
 * верно или нет. Ошибки не логируются, ничего не блокируется — это
 * самоконтроль по только что прочитанному.
 */
export default function InlineCheck({ check }: { check: TheoryCheck }) {
  const [picked, setPicked] = useState<number | null>(null);
  const done = picked !== null;

  function optionClasses(i: number): string {
    const base = "w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors";
    if (!done) {
      return `${base} border-foreground/15 bg-surface hover:border-foreground/30`;
    }
    if (i === check.correct) return `${base} border-success bg-success/10 text-success`;
    if (i === picked) return `${base} border-danger bg-danger/10 text-danger`;
    return `${base} border-foreground/10 opacity-50`;
  }

  return (
    <div className="mt-4 rounded-xl border border-accent/25 bg-accent/5 p-4">
      <p className="text-sm font-medium">🤔 Проверь себя: {check.question}</p>
      <div className="mt-2 grid gap-1.5">
        {check.options.map((option, i) => (
          <button
            key={i}
            type="button"
            disabled={done}
            onClick={() => setPicked(i)}
            className={optionClasses(i)}
          >
            {option}
          </button>
        ))}
      </div>
      {done && (
        <p className={`mt-2 text-sm ${picked === check.correct ? "text-success" : "text-danger"}`}>
          {picked === check.correct ? "Точно!" : "Не совсем — верный ответ подсвечен."}
        </p>
      )}
    </div>
  );
}
