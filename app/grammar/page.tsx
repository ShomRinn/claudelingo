"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import { stageSummaries } from "@/lib/skills/numbers";
import { buildQuestionItems, questionStages } from "@/lib/skills/questions";
import { loadQuestionNouns } from "@/lib/skills/questionNouns";
import { buildVerbItems, verbStages } from "@/lib/skills/verbs";
import { buildTimeItems, timeStages } from "@/lib/skills/time";
import { progressFromRows, type SkillRow } from "@/lib/skills/progress";
import type { StageSummary } from "@/lib/skills/engine";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | {
      phase: "ready";
      numbers: StageSummary[];
      questions: StageSummary[];
      verbs: StageSummary[];
      time: StageSummary[];
    };

async function rows(prefix: string): Promise<SkillRow[]> {
  const res = await fetch(`/api/skills?prefix=${prefix}`);
  if (!res.ok) throw new Error(prefix);
  return ((await res.json()) as { items: SkillRow[] }).items;
}

/** Раздел «Числа и грамматика»: темы со шкалой прогресса. */
export default function GrammarPage() {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    void (async () => {
      try {
        const [num, q, verbs, time, nouns] = await Promise.all([
          rows("num"),
          rows("q"),
          rows("v"),
          rows("t"),
          loadQuestionNouns(),
        ]);
        setState({
          phase: "ready",
          numbers: stageSummaries(progressFromRows(num)),
          questions: questionStages(buildQuestionItems(nouns), progressFromRows(q)),
          verbs: verbStages(buildVerbItems(), progressFromRows(verbs)),
          time: timeStages(buildTimeItems(), progressFromRows(time)),
        });
      } catch {
        setState({ phase: "error", message: "Не удалось загрузить прогресс." });
      }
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
            <TopicCard title="Числа" href="/grammar/numbers" stages={state.numbers} />
            <TopicCard title="Вопросы" href="/grammar/questions" stages={state.questions} />
            <TopicCard title="Глаголы" href="/grammar/verbs" stages={state.verbs} />
            <TopicCard title="Дни и время" href="/grammar/time" stages={state.time} />
          </div>
        )}
      </div>
    </main>
  );
}

function TopicCard({
  title,
  href,
  stages,
}: {
  title: string;
  href: string;
  stages: StageSummary[];
}) {
  const total = stages.reduce((n, s) => n + s.total, 0);
  const learned = stages.reduce((n, s) => n + s.learned, 0);
  // текущая ступень — первая открытая, где ещё есть что учить
  const current =
    stages.find((s) => s.unlocked && s.total > 0 && s.learned < s.total) ?? stages.at(-1);
  const pct = total ? Math.round((learned / total) * 100) : 0;
  return (
    <section className="rounded-2xl bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-semibold">{title}</h2>
        <Link
          href={href}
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
