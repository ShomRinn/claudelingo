"use client";

import { useState } from "react";

type Props = {
  lemma: string;
  /** правильная форма, о которой спрашиваем */
  form: string;
  /** контекст упражнения (клетка парадигмы, вопрос) — уточняет объяснение */
  hint?: string;
};

type State =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "shown"; text: string }
  | { phase: "error" };

/** Кнопка «Почему так?» после ошибки: краткое объяснение формы от Haiku. */
export default function WhyButton({ lemma, form, hint }: Props) {
  const [state, setState] = useState<State>({ phase: "idle" });

  async function explain() {
    if (state.phase === "loading" || state.phase === "shown") return;
    setState({ phase: "loading" });
    const res = await fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lemma, form, hint }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    if (!res?.ok || typeof body?.explanation !== "string") {
      setState({ phase: "error" });
      return;
    }
    setState({ phase: "shown", text: body.explanation });
  }

  if (state.phase === "shown") {
    return (
      <div className="mt-3 rounded-xl bg-foreground/5 p-3 text-left text-sm text-foreground/80">
        {state.text}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => void explain()}
      disabled={state.phase === "loading"}
      className="mt-3 text-sm font-medium text-accent hover:underline disabled:opacity-50"
    >
      {state.phase === "loading"
        ? "Думаю…"
        : state.phase === "error"
          ? "Не вышло — попробовать ещё раз"
          : "Почему так?"}
    </button>
  );
}
