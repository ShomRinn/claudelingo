"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import { NUMBER_ITEMS, stageSummaries, type ProgressMap } from "@/lib/skills/numbers";
import { progressFromRows, type SkillRow } from "@/lib/skills/progress";
import { isLearned } from "@/lib/learned";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; numbers: ProgressMap };

/** Раздел «Числа и грамматика»: темы со шкалой прогресса. */
export default function GrammarPage() {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/skills?prefix=num").catch(() => null);
      if (!res?.ok) {
        setState({ phase: "error", message: "Не удалось загрузить прогресс." });
        return;
      }
      const body = (await res.json()) as { items: SkillRow[] };
      setState({ phase: "ready", numbers: progressFromRows(body.items) });
    })();
  }, []);

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
          ← К программе
        </Link>
        <h1 className="mt-4 font-heading text-3xl font-semibold">Числа и грамматика</h1>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Загружаю прогресс…" />
          </div>
        )}
        {state.phase === "error" && <p className="mt-6 text-danger">{state.message}</p>}

        {state.phase === "ready" && (
          <div className="mt-6 space-y-3">
            <NumbersCard progress={state.numbers} />
            <SoonCard title="Вопросы" hint="kas, ko, kur… и окончания слов под них" />
            <SoonCard title="Глаголы" hint="aš, tu, jis… и окончания глаголов" />
          </div>
        )}
      </div>
    </main>
  );
}

function NumbersCard({ progress }: { progress: ProgressMap }) {
  const total = NUMBER_ITEMS.length;
  const learned = NUMBER_ITEMS.filter((i) => {
    const c = progress.get(i.key);
    return c ? isLearned(c) : false;
  }).length;
  const current = stageSummaries(progress).filter((s) => s.unlocked).at(-1);
  const pct = Math.round((learned / total) * 100);
  return (
    <section className="rounded-2xl bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-semibold">Числа</h2>
        <Link
          href="/grammar/numbers"
          className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-ink shadow-sm"
        >
          Учить
        </Link>
      </div>
      <div
        className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-foreground/10"
        role="img"
        aria-label={`выучено ${learned} из ${total}`}
      >
        <div className="h-full bg-success" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs text-foreground/70">
        выучено {learned} из {total} ({pct}%)
        {current && <> · сейчас: {current.title}</>}
      </p>
    </section>
  );
}

function SoonCard({ title, hint }: { title: string; hint: string }) {
  return (
    <section className="rounded-2xl bg-surface p-5 opacity-60 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-semibold">{title}</h2>
        <span className="rounded-full bg-foreground/10 px-3 py-1 text-xs font-medium">скоро</span>
      </div>
      <p className="mt-1 text-sm text-foreground/70">{hint}</p>
    </section>
  );
}
