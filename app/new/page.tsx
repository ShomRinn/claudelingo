"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PdfDrop, { type UploadedBook } from "@/components/PdfDrop";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import { LANGS, PROJECT_LANGS } from "@/lib/langs";
import { useT } from "@/lib/i18n";

type Flow =
  | { phase: "idle" }
  | { phase: "preparing"; book: number; books: number }
  | { phase: "analyzing"; book: number; books: number; part: number; parts: number }
  | {
      phase: "error";
      message: string;
      resume?: { books: UploadedBook[]; bookIndex: number; part: number; parts?: number };
    };

async function readError(res: Response): Promise<string> {
  const body = await res.json().catch(() => null);
  if (body?.error) return body.error;
  if (res.status === 422)
    return "Модель не смогла разобрать эту часть книги даже со второй попытки.";
  if (res.status === 502) return "Сервис модели сейчас недоступен. Попробуй чуть позже.";
  return `Сервер ответил ${res.status}`;
}

const LANG_FLAGS: Record<string, string> = {
  lt: "🇱🇹",
  es: "🇪🇸",
  en: "🇬🇧",
  de: "🇩🇪",
  fr: "🇫🇷",
};

/** Новый проект: язык → книги (можно несколько) → анализ → программа. */
export default function NewProjectPage() {
  const router = useRouter();
  const { lang: uiLang, t } = useT();
  const [title, setTitle] = useState("");
  const [targetLang, setTargetLang] = useState("es");
  const [teachingLang, setTeachingLang] = useState<"ru" | "en">("ru");
  const [flow, setFlow] = useState<Flow>({ phase: "idle" });

  const finish = useCallback(
    async (programId: number) => {
      // новый проект сразу становится активным
      await fetch("/api/program/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ programId }),
      }).catch(() => null);
      router.push("/program");
    },
    [router],
  );

  /** Прогнать книги по конвейеру: prepare + анализ частей, последовательно. */
  const runPipeline = useCallback(
    async (books: UploadedBook[], startBook: number, startPart: number, knownParts?: number) => {
      for (let bookIndex = startBook; bookIndex < books.length; bookIndex++) {
        const book = books[bookIndex];
        let parts = bookIndex === startBook ? (knownParts ?? 0) : 0;
        let firstPart = bookIndex === startBook ? startPart : 1;
        if (parts === 0 && firstPart === 1) {
          setFlow({ phase: "preparing", book: bookIndex + 1, books: books.length });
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
              resume: { books, bookIndex, part: 1 },
            });
            return;
          }
          if (!res.ok) {
            setFlow({
              phase: "error",
              message: await readError(res),
              resume: { books, bookIndex, part: 1 },
            });
            return;
          }
          parts = (await res.json()).parts;
        }
        for (let part = firstPart; parts === 0 || part <= parts; part++) {
          setFlow({
            phase: "analyzing",
            book: bookIndex + 1,
            books: books.length,
            part,
            parts: parts || part,
          });
          let res: Response;
          try {
            res = await fetch("/api/program/analyze", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ bookId: book.bookId, part }),
            });
          } catch {
            setFlow({
              phase: "error",
              message: "Обрыв сети во время анализа.",
              resume: { books, bookIndex, part, parts: parts || undefined },
            });
            return;
          }
          if (!res.ok) {
            setFlow({
              phase: "error",
              message: await readError(res),
              resume: { books, bookIndex, part, parts: parts || undefined },
            });
            return;
          }
          const body = await res.json();
          parts = body.parts;
          if (part >= parts) break;
        }
        firstPart = 1;
      }
      await finish(books[0].programId ?? 0);
    },
    [finish],
  );

  const chip = (active: boolean) =>
    `rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
      active
        ? "bg-accent text-accent-ink"
        : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10"
    }`;

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <Link href="/" className="text-sm text-foreground/70 hover:text-foreground">
          {t("common.toLibrary")}
        </Link>
        <h1 className="mt-2 font-heading text-3xl font-semibold">{t("new.title")}</h1>

        {flow.phase === "preparing" && (
          <div className="mt-6">
            <Spinner
              text={`Книга ${flow.book} из ${flow.books}: считаю страницы и режу на части…`}
            />
          </div>
        )}
        {flow.phase === "analyzing" && (
          <div className="mt-6">
            <Spinner
              text={`Книга ${flow.book} из ${flow.books} · анализирую часть ${flow.part} из ${flow.parts}… Это небыстро — можно отойти за кофе.`}
            />
          </div>
        )}

        {flow.phase === "error" && (
          <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{flow.message}</p>
            <div className="mt-3 flex gap-3">
              {flow.resume && (
                <button
                  type="button"
                  onClick={() =>
                    void runPipeline(
                      flow.resume!.books,
                      flow.resume!.bookIndex,
                      flow.resume!.part,
                      flow.resume!.parts,
                    )
                  }
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
                >
                  {t("new.resume")}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFlow({ phase: "idle" })}
                className="rounded-lg px-4 py-2 text-sm text-foreground/70"
              >
                {t("new.close")}
              </button>
            </div>
          </div>
        )}

        {flow.phase === "idle" && (
          <div className="mt-6 rounded-2xl bg-surface p-8 shadow-sm">
            <div className="mb-4 flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>

            <p className="text-sm text-foreground/70">{t("new.whichLang")}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PROJECT_LANGS.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setTargetLang(code)}
                  className={chip(targetLang === code)}
                >
                  {LANG_FLAGS[code]} {uiLang === "ru" ? LANGS[code].nameRu : LANGS[code].nameEn}
                </button>
              ))}
            </div>

            <p className="mt-4 text-sm text-foreground/70">{t("new.teaching")}</p>
            <div className="mt-2 flex gap-1.5">
              <button
                type="button"
                onClick={() => setTeachingLang("ru")}
                className={chip(teachingLang === "ru")}
              >
                {t("new.teachingRu")}
              </button>
              <button
                type="button"
                onClick={() => setTeachingLang("en")}
                className={chip(teachingLang === "en")}
              >
                {t("new.teachingEn")}
              </button>
            </div>

            <label className="mt-4 block">
              <span className="text-sm text-foreground/70">
                {t("new.projectTitle")}
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("new.titlePlaceholder")}
                className="mt-1 w-full rounded-lg border border-foreground/15 bg-background px-4 py-3 outline-none focus:border-accent"
              />
            </label>

            <p className="mt-4 mb-3 text-sm text-foreground/70">
              {t("new.uploadHint")}
            </p>
            <PdfDrop
              newProject
              multiple
              projectTitle={title.trim() || undefined}
              targetLang={targetLang}
              teachingLang={teachingLang}
              onUploaded={(books) => void runPipeline(books, 0, 1)}
              onError={(message) => setFlow({ phase: "error", message })}
            />
          </div>
        )}
      </div>
    </main>
  );
}
