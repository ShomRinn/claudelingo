"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Logo from "@/components/Logo";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import { saveSettings } from "@/lib/clientSettings";

type LibraryProgram = {
  id: number;
  title: string;
  lang: string | null;
  emoji: string | null;
  chapters: number;
  done: number;
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; programs: LibraryProgram[]; active: number | null };

/** Обложки без картинок: градиент по id + эмодзи проекта. */
const COVER_GRADIENTS = [
  "from-amber-400 to-orange-600",
  "from-sky-400 to-indigo-600",
  "from-emerald-400 to-teal-600",
  "from-rose-400 to-red-600",
  "from-violet-400 to-purple-600",
  "from-lime-400 to-green-600",
];

function coverEmoji(p: LibraryProgram): string {
  if (p.emoji) return p.emoji;
  if (p.lang === "lt" || /литов/i.test(p.title)) return "🇱🇹";
  return "📘";
}

/** Библиотека: каждый проект — книга на полке; плюс создание нового. */
export default function LibraryPage() {
  const router = useRouter();
  const [state, setState] = useState<State>({ phase: "loading" });
  const [opening, setOpening] = useState<number | null>(null);

  const load = useCallback(async () => {
    // настройки живут в БД (шаг 60) — подтягиваем в localStorage
    void fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => b?.settings && saveSettings(b.settings))
      .catch(() => null);
    const res = await fetch("/api/program/list").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить библиотеку." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", programs: body.programs ?? [], active: body.active });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function open(programId: number) {
    if (opening !== null) return;
    setOpening(programId);
    const res = await fetch("/api/program/select", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ programId }),
    }).catch(() => null);
    if (res?.ok) {
      router.push("/program");
      return;
    }
    setOpening(null);
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-2xl">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div>
            <Logo />
            <h1 className="mt-2 font-heading text-3xl font-semibold">Библиотека</h1>
            <p className="mt-1 text-sm text-foreground/70">
              Каждый проект — своя книга, программа и словарь.
            </p>
          </div>
          <Link
            href="/settings"
            aria-label="Настройки"
            title="Настройки"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-sm transition-colors hover:bg-accent/10"
          >
            <span aria-hidden>⚙️</span>
          </Link>
        </header>

        {state.phase === "loading" && <Spinner text="Открываю библиотеку…" />}

        {state.phase === "error" && (
          <div className="rounded-2xl border border-danger/30 bg-danger/5 p-5">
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

        {state.phase === "ready" && (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3">
            {state.programs.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => void open(p.id)}
                disabled={opening !== null}
                className="group text-left disabled:opacity-60"
              >
                <div
                  className={`relative flex aspect-[3/4] flex-col justify-between overflow-hidden rounded-r-2xl rounded-l-md bg-gradient-to-br p-4 text-white shadow-md transition-transform group-hover:-translate-y-1 group-hover:shadow-lg ${
                    COVER_GRADIENTS[i % COVER_GRADIENTS.length]
                  }`}
                >
                  {/* корешок книги */}
                  <div className="absolute inset-y-0 left-0 w-2 bg-black/20" />
                  <span className="ml-2 text-4xl drop-shadow-sm" aria-hidden>
                    {coverEmoji(p)}
                  </span>
                  <div className="ml-2">
                    <p className="font-heading text-lg leading-snug font-semibold drop-shadow-sm">
                      {p.title}
                    </p>
                    {p.chapters > 0 && (
                      <>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                          <div
                            className="h-full rounded-full bg-white/90"
                            style={{ width: `${(p.done / p.chapters) * 100}%` }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-white/85">
                          {opening === p.id
                            ? "Открываю…"
                            : `пройдено ${p.done} из ${p.chapters}`}
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </button>
            ))}

            <Link href="/new" className="group text-left">
              <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-r-2xl rounded-l-md border-2 border-dashed border-foreground/25 bg-surface p-4 text-center shadow-sm transition-all group-hover:-translate-y-1 group-hover:border-accent group-hover:shadow-md">
                <span className="text-3xl text-foreground/50" aria-hidden>
                  ＋
                </span>
                <p className="font-medium">Новый проект</p>
                <p className="text-xs text-foreground/60">
                  загрузи книгу — соберу программу
                </p>
              </div>
            </Link>
          </div>
        )}

        {state.phase === "ready" && state.programs.length === 0 && (
          <div className="mt-8 flex justify-center">
            <Mascot mood="idle" size={110} />
          </div>
        )}
      </div>
    </main>
  );
}
