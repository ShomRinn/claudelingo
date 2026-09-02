"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";

type StatsData = {
  days: Record<string, number>;
  vocabGrowth: { week: string; added: number; total: number }[];
  states: { new: number; learning: number; review: number; relearning: number; learned: number };
  totals: { reviews: number; words: number };
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: StatsData };

const WEEKS = 16;

/** Сетка последних WEEKS недель: колонки — недели, ряды — дни (пн…вс). */
function calendarGrid(): string[][] {
  const today = new Date();
  const shift = (today.getDay() + 6) % 7; // понедельник текущей недели
  const monday = new Date(today);
  monday.setDate(today.getDate() - shift - (WEEKS - 1) * 7);
  const columns: string[][] = [];
  for (let w = 0; w < WEEKS; w++) {
    const column: string[] = [];
    for (let d = 0; d < 7; d++) {
      const day = new Date(monday);
      day.setDate(monday.getDate() + w * 7 + d);
      column.push(
        `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`,
      );
    }
    columns.push(column);
  }
  return columns;
}

function intensity(count: number): string {
  if (count === 0) return "bg-foreground/10";
  if (count < 5) return "bg-accent/30";
  if (count < 15) return "bg-accent/60";
  return "bg-accent";
}

const STATE_LABELS: [keyof StatsData["states"], string, string][] = [
  ["new", "новые", "text-foreground/70"],
  ["learning", "учатся", "text-accent"],
  ["relearning", "повторно", "text-danger"],
  ["review", "в ротации", "text-foreground"],
  ["learned", "выучены", "text-success"],
];

export default function StatsPage() {
  const [state, setState] = useState<State>({ phase: "loading" });

  const load = useCallback(async () => {
    const res = await fetch("/api/stats").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить статистику." });
      return;
    }
    setState({ phase: "ready", data: await res.json() });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const data = state.phase === "ready" ? state.data : null;
  const grid = calendarGrid();
  const growth = data?.vocabGrowth ?? [];
  const maxTotal = Math.max(1, ...growth.map((g) => g.total));
  const todayKey = grid[WEEKS - 1]?.[(new Date().getDay() + 6) % 7];

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
        </div>
        <h1 className="mt-2 font-heading text-3xl font-semibold">Статистика</h1>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Считаю занятия…" />
          </div>
        )}

        {state.phase === "error" && (
          <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{state.message}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
            >
              Попробовать ещё раз
            </button>
          </div>
        )}

        {data && (
          <div className="mt-6 space-y-6">
            <section className="rounded-2xl bg-surface p-6 shadow-sm">
              <h2 className="font-heading text-lg font-semibold">Календарь занятий</h2>
              <p className="mt-1 text-sm text-foreground/70">
                Повторы слов и созданный контент за последние {WEEKS} недель.
              </p>
              <div className="mt-4 overflow-x-auto">
                <div className="flex gap-1">
                  {grid.map((week, wi) => (
                    <div key={wi} className="flex flex-col gap-1">
                      {week.map((day) => {
                        const count = data.days[day] ?? 0;
                        return (
                          <div
                            key={day}
                            title={`${day}: ${count}`}
                            className={`h-4 w-4 rounded-sm ${intensity(count)} ${
                              day === todayKey ? "ring-1 ring-foreground/40" : ""
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
              <p className="mt-3 text-xs text-foreground/60">
                Всего повторов: {data.totals.reviews}. Никаких стриков — пропуски дней
                ничего не ломают.
              </p>
            </section>

            <section className="rounded-2xl bg-surface p-6 shadow-sm">
              <h2 className="font-heading text-lg font-semibold">Рост словаря</h2>
              <p className="mt-1 text-sm text-foreground/70">
                Слов в словаре по неделям (сейчас: {data.totals.words}).
              </p>
              <div className="mt-4 flex h-32 items-end gap-1">
                {growth.map((g) => (
                  <div
                    key={g.week}
                    title={`${g.week}: всего ${g.total} (+${g.added})`}
                    className="flex-1 rounded-t bg-accent/70"
                    style={{ height: `${Math.max(6, (g.total / maxTotal) * 100)}%` }}
                  />
                ))}
                {growth.length === 0 && (
                  <p className="text-sm text-foreground/60">Слов пока нет.</p>
                )}
              </div>
              {growth.length > 0 && (
                <div className="mt-1 flex justify-between text-xs text-foreground/60">
                  <span>{growth[0].week}</span>
                  <span>{growth[growth.length - 1].week}</span>
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-surface p-6 shadow-sm">
              <h2 className="font-heading text-lg font-semibold">Слова по состояниям</h2>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-center sm:grid-cols-5">
                {STATE_LABELS.map(([key, label, cls]) => (
                  <div key={key} className="rounded-xl bg-foreground/5 p-3">
                    <dt className="text-xs text-foreground/60">{label}</dt>
                    <dd className={`font-heading text-2xl font-semibold ${cls}`}>
                      {data.states[key]}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
