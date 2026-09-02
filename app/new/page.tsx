"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PdfDrop, { type UploadedBook } from "@/components/PdfDrop";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";

type Flow =
  | { phase: "idle" }
  | { phase: "preparing" }
  | { phase: "analyzing"; part: number; parts: number }
  | {
      phase: "error";
      message: string;
      resume?: { bookId: number; programId: number; part: number; parts?: number };
    };

async function readError(res: Response): Promise<string> {
  const body = await res.json().catch(() => null);
  if (body?.error) return body.error;
  if (res.status === 422)
    return "Модель не смогла разобрать эту часть книги даже со второй попытки.";
  if (res.status === 502) return "Сервис модели сейчас недоступен. Попробуй чуть позже.";
  return `Сервер ответил ${res.status}`;
}

/** Новый проект: название → книга → анализ → программа готова. */
export default function NewProjectPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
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

  const analyzeFrom = useCallback(
    async (bookId: number, programId: number, startPart: number, knownParts?: number) => {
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
            resume: { bookId, programId, part, parts: parts || undefined },
          });
          return;
        }
        if (!res.ok) {
          setFlow({
            phase: "error",
            message: await readError(res),
            resume: { bookId, programId, part, parts: parts || undefined },
          });
          return;
        }
        const body = await res.json();
        parts = body.parts;
        if (part >= parts) break;
      }
      await finish(programId);
    },
    [finish],
  );

  const startPipeline = useCallback(
    async (book: UploadedBook) => {
      const programId = book.programId ?? 0;
      setFlow({ phase: "preparing" });
      let res: Response;
      try {
        res = await fetch("/api/program/prepare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookId: book.bookId }),
        });
      } catch {
        setFlow({ phase: "error", message: "Обрыв сети при подготовке файла." });
        return;
      }
      if (!res.ok) {
        setFlow({ phase: "error", message: await readError(res) });
        return;
      }
      const { parts } = await res.json();
      await analyzeFrom(book.bookId, programId, 1, parts);
    },
    [analyzeFrom],
  );

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <Link href="/" className="text-sm text-foreground/70 hover:text-foreground">
          ← Библиотека
        </Link>
        <h1 className="mt-2 font-heading text-3xl font-semibold">Новый проект</h1>

        {flow.phase === "preparing" && (
          <div className="mt-6">
            <Spinner text="Готовлю файл: считаю страницы и режу на части…" />
          </div>
        )}
        {flow.phase === "analyzing" && (
          <div className="mt-6">
            <Spinner
              text={`Анализирую часть ${flow.part} из ${flow.parts}… Это небыстро — можно отойти за кофе.`}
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
                    void analyzeFrom(
                      flow.resume!.bookId,
                      flow.resume!.programId,
                      flow.resume!.part,
                      flow.resume!.parts,
                    )
                  }
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
                >
                  Продолжить с части {flow.resume.part}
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

        {flow.phase === "idle" && (
          <div className="mt-6 rounded-2xl bg-surface p-8 shadow-sm">
            <div className="mb-4 flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <label className="mb-4 block">
              <span className="text-sm text-foreground/70">
                Название проекта (можно оставить пустым — возьму из файла)
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Испанский с нуля…"
                className="mt-1 w-full rounded-lg border border-foreground/15 bg-background px-4 py-3 outline-none focus:border-accent"
              />
            </label>
            <p className="mb-4 text-sm text-foreground/70">
              Загрузи PDF учебника — я разберу его на темы и построю программу занятий.
            </p>
            <PdfDrop
              newProject
              projectTitle={title.trim() || undefined}
              onUploaded={(book) => void startPipeline(book)}
              onError={(message) => setFlow({ phase: "error", message })}
            />
          </div>
        )}
      </div>
    </main>
  );
}
