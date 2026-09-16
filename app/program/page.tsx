"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PdfDrop, { type UploadedBook } from "@/components/PdfDrop";
import Spinner from "@/components/Spinner";
import ProgramPath, {
  type BookView,
  type ChapterView,
} from "@/components/ProgramPath";
import Mascot from "@/components/Mascot";
import { saveSettings } from "@/lib/clientSettings";
import { useT } from "@/lib/i18n";

type ProgramData = {
  id: number;
  title: string;
  lang?: string | null;
  chapters: ChapterView[];
  books: BookView[];
};

type Flow =
  | { phase: "idle" }
  | { phase: "uploading"; percent: number }
  | { phase: "preparing" }
  | { phase: "analyzing"; part: number; parts: number }
  | {
      phase: "error";
      message: string;
      resume?: { bookId: number; part: number; parts?: number };
      resumePrepare?: { bookId: number };
    };

async function readError(res: Response): Promise<string> {
  const body = await res.json().catch(() => null);
  if (body?.error) return body.error;
  if (res.status === 422) return "Модель не смогла разобрать эту часть книги даже со второй попытки.";
  if (res.status === 502) return "Сервис модели сейчас недоступен. Попробуй чуть позже.";
  return `Сервер ответил ${res.status}`;
}

export default function Home() {
  const router = useRouter();
  const { t } = useT();
  const [program, setProgram] = useState<ProgramData | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [flow, setFlow] = useState<Flow>({ phase: "idle" });
  const [addingBook, setAddingBook] = useState(false);
  const [dueCount, setDueCount] = useState(0);
  const [mistakeCount, setMistakeCount] = useState(0);
  const [trainingsOpen, setTrainingsOpen] = useState(false);

  const reload = useCallback(async () => {
    // настройки живут в БД (шаг 60) — подтягиваем в localStorage
    void fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => b?.settings && saveSettings(b.settings))
      .catch(() => null);
    const [programRes, vocabRes, mistakesRes] = await Promise.all([
      fetch("/api/program").catch(() => null),
      fetch("/api/vocab?due=1").catch(() => null),
      fetch("/api/mistake").catch(() => null),
    ]);
    if (programRes?.ok) {
      const body = await programRes.json();
      setProgram(body.program);
    }
    if (vocabRes?.ok) {
      const body = await vocabRes.json();
      setDueCount(body.stats?.due ?? 0);
    }
    if (mistakesRes?.ok) {
      const body = await mistakesRes.json();
      setMistakeCount(body.mistakes?.length ?? 0);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    // setState здесь только после await внутри reload — каскадных рендеров нет
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);

  const analyzeFrom = useCallback(
    async (bookId: number, startPart: number, knownParts?: number) => {
      let parts = knownParts ?? 0;
      for (let part = startPart; parts === 0 || part <= parts; part++) {
        setFlow({ phase: "analyzing", part, parts: parts || part });
        let res: Response;
        try {
          res = await fetch("/api/program/analyze", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bookId, part }),
          });
        } catch {
          setFlow({
            phase: "error",
            message: "Обрыв сети во время анализа.",
            resume: { bookId, part, parts: parts || undefined },
          });
          return;
        }
        if (!res.ok) {
          setFlow({
            phase: "error",
            message: await readError(res),
            resume: { bookId, part, parts: parts || undefined },
          });
          return;
        }
        const body = await res.json();
        parts = body.parts;
        if (part >= parts) break;
      }
      setFlow({ phase: "idle" });
      setAddingBook(false);
      await reload();
    },
    [reload],
  );

  const startPipeline = useCallback(
    async (book: UploadedBook) => {
      setFlow({ phase: "preparing" });
      let res: Response;
      try {
        res = await fetch("/api/program/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookId: book.bookId }),
        });
      } catch {
        setFlow({
          phase: "error",
          message: "Обрыв сети при подготовке файла.",
          resumePrepare: { bookId: book.bookId },
        });
        return;
      }
      if (!res.ok) {
        setFlow({
          phase: "error",
          message: await readError(res),
          resumePrepare: { bookId: book.bookId },
        });
        return;
      }
      const { parts } = await res.json();
      await analyzeFrom(book.bookId, 1, parts);
    },
    [analyzeFrom],
  );

  async function resetProgram() {
    if (!program) return;
    if (!confirm("Сбросить программу и загрузить другой PDF? Словарь останется.")) {
      return;
    }
    const res = await fetch(`/api/program?id=${program.id}`, { method: "DELETE" });
    if (res.ok) {
      setProgram(null);
      setFlow({ phase: "idle" });
    }
  }

  const busy =
    flow.phase === "uploading" ||
    flow.phase === "preparing" ||
    flow.phase === "analyzing";
  const showDrop =
    loaded && !busy && (!program || program.chapters.length === 0 || addingBook);

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div>
            <Link href="/" className="text-sm text-foreground/70 hover:text-foreground">
              {t("common.toLibrary").replace("← ", "← ")}
            </Link>
            <h1 className="mt-2 font-heading text-3xl font-semibold">
              {program && program.chapters.length > 0 && !addingBook
                ? program.title
                : "Начнём с учебника"}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/settings"
              aria-label="Настройки"
              title="Настройки"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-sm transition-colors hover:bg-accent/10"
            >
              <span aria-hidden>⚙️</span>
            </Link>
            <Link
              href="/stats"
              aria-label="Статистика"
              title="Статистика"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-sm transition-colors hover:bg-accent/10"
            >
              <span aria-hidden>📈</span>
            </Link>
            {mistakeCount > 0 && (
              <Link
                href="/mistakes"
                className="rounded-full bg-danger px-4 py-2 text-sm font-medium whitespace-nowrap text-white shadow-sm"
              >
                {t("program.mistakes")} · {mistakeCount}
              </Link>
            )}
            {dueCount > 0 && (
              <Link
                href="/vocab"
                className="rounded-full bg-accent px-4 py-2 text-sm font-medium whitespace-nowrap text-accent-ink shadow-sm"
              >
                {t("program.words")} · {dueCount}
              </Link>
            )}
          </div>
        </header>

        {loaded && !busy && !addingBook && program && program.chapters.length > 0 && (
          <div className="mb-8 space-y-3">
            <Link
              href="/daily"
              className="flex items-center justify-between gap-3 rounded-2xl bg-accent px-5 py-4 font-medium text-accent-ink shadow-sm transition-transform hover:scale-[1.01]"
            >
              <span className="whitespace-nowrap">{t("program.daily")}</span>
              <span className="hidden text-sm opacity-80 sm:inline">
                {t("program.dailyHint")}
              </span>
              <span className="text-sm opacity-80 sm:hidden">→</span>
            </Link>

            {program.chapters.some((c) => c.status === "done") && (
              <Link
                href="/marathon"
                className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-5 py-4 font-medium shadow-sm transition-transform hover:scale-[1.01]"
              >
                <span className="whitespace-nowrap">{t("program.marathon")}</span>
                <span className="hidden text-sm text-foreground/70 sm:inline">
                  {t("program.marathonHint")}
                </span>
                <span className="text-sm text-foreground/70 sm:hidden">→</span>
              </Link>
            )}

            <Link
              href="/cards"
              className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-5 py-4 font-medium shadow-sm transition-transform hover:scale-[1.01]"
            >
              <span className="whitespace-nowrap">{t("program.cards")}</span>
              <span className="hidden text-sm text-foreground/70 sm:inline">
                {t("program.cardsHint")}
              </span>
              <span className="text-sm text-foreground/70 sm:hidden">→</span>
            </Link>

            {/* тренажёр чисел пока только для литовского */}
            {(program.lang ?? "lt") === "lt" && (
              <Link
                href="/grammar"
                className="flex items-center justify-between gap-3 rounded-2xl bg-surface px-5 py-4 font-medium shadow-sm transition-transform hover:scale-[1.01]"
              >
                <span className="whitespace-nowrap">{t("program.grammar")}</span>
                <span className="hidden text-sm text-foreground/70 sm:inline">
                  {t("program.grammarHint")}
                </span>
                <span className="text-sm text-foreground/70 sm:hidden">→</span>
              </Link>
            )}

            {program.chapters.some((c) => c.status === "done") && (
              <div className="rounded-2xl bg-surface shadow-sm">
                <button
                  type="button"
                  onClick={() => setTrainingsOpen((o) => !o)}
                  className="flex w-full items-center justify-between px-5 py-3.5 font-medium"
                >
                  <span>{t("program.trainings")}</span>
                  <span className="text-sm text-foreground/70">
                    {t("program.modes")} {trainingsOpen ? "▴" : "▾"}
                  </span>
                </button>
                {trainingsOpen && (
                  <nav className="grid grid-cols-3 gap-2 px-4 pb-4 sm:grid-cols-4">
                    {[
                      { href: "/dictation", label: "Диктант", icon: "🎧" },
                      { href: "/recall", label: "По памяти", icon: "🧠" },
                      { href: "/shadowing", label: "Вслух", icon: "🗣" },
                      { href: "/listening", label: "Аудирование", icon: "👂" },
                      { href: "/forms", label: "Формы", icon: "🔠" },
                      { href: "/endings", label: "Окончания", icon: "✍️" },
                      { href: "/drill", label: "Один падеж", icon: "🔁" },
                      { href: "/transform", label: "Смена формы", icon: "🔀" },
                      { href: "/cloze", label: "Предлоги", icon: "🔗" },
                      { href: "/mining", label: "Из учебника", icon: "⛏" },
                      { href: "/weak", label: "Слабые места", icon: "🩹" },
                      { href: "/stories", label: "Истории", icon: "📖" },
                      { href: "/pronounce", label: "Произношение", icon: "🎤" },
                    ].map(({ href, label, icon }) => (
                      <Link
                        key={href}
                        href={href}
                        className="flex flex-col items-center gap-1 rounded-xl bg-foreground/5 px-2 py-3 text-center transition-colors hover:bg-accent/10"
                      >
                        <span aria-hidden className="text-lg">
                          {icon}
                        </span>
                        <span className="text-xs font-medium leading-tight">{label}</span>
                      </Link>
                    ))}
                  </nav>
                )}
              </div>
            )}
          </div>
        )}

        {!loaded && <Spinner text="Загружаю программу…" />}

        {flow.phase === "preparing" && <Spinner text="Готовлю файл: считаю страницы и режу на части…" />}
        {flow.phase === "analyzing" && (
          <Spinner text={`Анализирую часть ${flow.part} из ${flow.parts}… Это небыстро — можно отойти за кофе.`} />
        )}

        {flow.phase === "error" && (
          <div className="mb-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{flow.message}</p>
            <div className="mt-3 flex gap-3">
              {flow.resume && (
                <button
                  type="button"
                  onClick={() =>
                    void analyzeFrom(
                      flow.resume!.bookId,
                      flow.resume!.part,
                      flow.resume!.parts,
                    )
                  }
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
                >
                  Продолжить с части {flow.resume.part}
                </button>
              )}
              {flow.resumePrepare && (
                <button
                  type="button"
                  onClick={() =>
                    void startPipeline({
                      bookId: flow.resumePrepare!.bookId,
                      fileName: "",
                    })
                  }
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
                >
                  Повторить подготовку
                </button>
              )}
              <button
                type="button"
                onClick={() => setFlow({ phase: "idle" })}
                className="rounded-lg px-4 py-2 text-sm text-foreground/70"
              >
                Закрыть
              </button>
            </div>
          </div>
        )}

        {showDrop && (
          <div className="rounded-2xl bg-surface p-8 shadow-sm">
            <div className="mb-4 flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mb-6 text-foreground/70">
              {addingBook
                ? "Вторая книга вольётся в ту же программу: пересечения тем объединятся."
                : "Загрузи PDF — я разберу его на темы и построю программу занятий."}
            </p>
            <PdfDrop
              multiple
              onUploaded={(books) =>
                void (async () => {
                  for (const book of books) await startPipeline(book);
                })()
              }
              onError={(message) => setFlow({ phase: "error", message })}
            />
            {addingBook && (
              <button
                type="button"
                onClick={() => setAddingBook(false)}
                className="mt-4 text-sm text-foreground/70"
              >
                ← Назад к программе
              </button>
            )}
          </div>
        )}

        {loaded && program && program.chapters.length > 0 && !addingBook && !busy && (
          <>
            <ProgramPath
              chapters={program.chapters}
              books={program.books}
              onOpenChapter={(chapterId) => router.push(`/lesson/${chapterId}`)}
            />
            <div className="mt-10 flex items-center justify-between border-t border-foreground/10 pt-6">
              <button
                type="button"
                onClick={() => setAddingBook(true)}
                className="rounded-lg bg-surface px-4 py-2 text-sm font-medium shadow-sm"
              >
                {t("program.addBook")}
              </button>
              <button
                type="button"
                onClick={() => void resetProgram()}
                className="text-sm text-danger hover:underline"
              >
                Сбросить и загрузить другой PDF
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
