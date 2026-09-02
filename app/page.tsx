"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Logo from "@/components/Logo";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import { saveSettings } from "@/lib/clientSettings";
import { useT } from "@/lib/i18n";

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

/** Обложки без картинок: спокойные «переплётные» цвета по порядку на полке. */
const COVERS = [
  { from: "#b45309", to: "#7c2d12" }, // тёплая охра
  { from: "#1d4ed8", to: "#1e1b4b" }, // полночно-синий
  { from: "#0f766e", to: "#134e4a" }, // хвойный
  { from: "#be123c", to: "#4c0519" }, // винный
  { from: "#6d28d9", to: "#312e81" }, // чернильный
  { from: "#4d7c0f", to: "#1a2e05" }, // оливковый
];

const LANG_EMOJI: Record<string, string> = {
  lt: "🇱🇹",
  es: "🇪🇸",
  en: "🇬🇧",
  de: "🇩🇪",
  fr: "🇫🇷",
};

function coverEmoji(p: LibraryProgram): string {
  return p.emoji ?? LANG_EMOJI[p.lang ?? ""] ?? "📘";
}

/** CSS-книга: тихая классическая обложка — корешок, срез страниц, линейки. */
function BookCover({
  program,
  index,
  caption,
}: {
  program: LibraryProgram;
  index: number;
  caption: string | null;
}) {
  const cover = COVERS[index % COVERS.length];
  return (
    <div
      className="book relative flex aspect-[3/4] flex-col overflow-hidden rounded-r-lg rounded-l-[3px] text-white"
      style={{
        background: `linear-gradient(160deg, ${cover.from} 0%, ${cover.to} 100%)`,
        boxShadow:
          "0 10px 20px -8px rgba(0,0,0,0.4), 0 2px 5px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.18)",
      }}
    >
      {/* корешок: узкая тень переплёта с тонкой линией сгиба */}
      <div
        className="absolute inset-y-0 left-0 w-[10px]"
        style={{
          background:
            "linear-gradient(90deg, rgba(0,0,0,0.32) 0%, rgba(0,0,0,0.12) 45%, rgba(255,255,255,0.16) 72%, rgba(0,0,0,0.08) 100%)",
        }}
      />
      {/* срез страниц справа */}
      <div
        className="absolute inset-y-[3px] right-0 w-[3px] rounded-r-lg"
        style={{
          background:
            "repeating-linear-gradient(180deg, #efe9db 0px, #efe9db 2px, #d6cfbd 2.5px, #efe9db 3px)",
        }}
      />
      {/* едва заметный свет сверху */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 30%, rgba(0,0,0,0.12) 100%)",
        }}
      />

      <div className="relative flex flex-1 flex-col items-center justify-center gap-3 px-5 pl-6 text-center">
        <span className="text-3xl" aria-hidden>
          {coverEmoji(program)}
        </span>
        {/* классические линейки вокруг названия */}
        <div className="w-full border-y border-white/30 py-2.5">
          <p
            className="font-heading text-lg leading-snug font-semibold"
            style={{ textShadow: "0 1px 2px rgba(0,0,0,0.3)" }}
          >
            {program.title}
          </p>
        </div>
      </div>

      <div className="relative px-5 pb-4 pl-6">
        {program.chapters > 0 && (
          <>
            <div className="h-1 w-full overflow-hidden rounded-full bg-black/25">
              <div
                className="h-full rounded-full bg-white/85"
                style={{ width: `${(program.done / program.chapters) * 100}%` }}
              />
            </div>
            {caption && <p className="mt-1.5 text-xs text-white/80">{caption}</p>}
          </>
        )}
      </div>
    </div>
  );
}

/** Библиотека: каждый проект — книга на полке; плюс создание нового. */
export default function LibraryPage() {
  const router = useRouter();
  const { t } = useT();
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
      setState({ phase: "error", message: t("library.error") });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", programs: body.programs ?? [], active: body.active });
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
            <h1 className="mt-2 font-heading text-3xl font-semibold">{t("library.title")}</h1>
            <p className="mt-1 text-sm text-foreground/70">{t("library.subtitle")}</p>
          </div>
          <Link
            href="/settings"
            aria-label={t("common.settings")}
            title={t("common.settings")}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-sm transition-colors hover:bg-accent/10"
          >
            <span aria-hidden>⚙️</span>
          </Link>
        </header>

        {state.phase === "loading" && <Spinner text={t("library.loading")} />}

        {state.phase === "error" && (
          <div className="rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{state.message}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
            >
              {t("common.retry")}
            </button>
          </div>
        )}

        {state.phase === "ready" && (
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
            {state.programs.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => void open(p.id)}
                disabled={opening !== null}
                className="book-link text-left disabled:opacity-60"
              >
                <BookCover
                  program={p}
                  index={i}
                  caption={
                    opening === p.id
                      ? t("library.opening")
                      : t("library.progress", { done: p.done, total: p.chapters })
                  }
                />
              </button>
            ))}

            <Link href="/new" className="book-link text-left">
              <div className="book flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-r-lg rounded-l-[3px] border-2 border-dashed border-foreground/25 bg-surface p-4 text-center shadow-sm">
                <span className="text-3xl text-foreground/50" aria-hidden>
                  ＋
                </span>
                <p className="font-medium">{t("library.new")}</p>
                <p className="text-xs text-foreground/60">{t("library.newHint")}</p>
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
