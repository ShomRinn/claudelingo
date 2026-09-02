"use client";

import { useRef, useState } from "react";

export type UploadedBook = { bookId: number; programId?: number; fileName: string };

type Props = {
  onUploaded: (book: UploadedBook) => void;
  onError: (message: string) => void;
  /** книга открывает новый проект, а не вливается в активный */
  newProject?: boolean;
  /** название нового проекта (по умолчанию — имя файла) */
  projectTitle?: string;
};

export default function PdfDrop({ onUploaded, onError, newProject, projectTitle }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState<"ru" | "lt">("ru");
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState(0);

  async function handleFile(file: File) {
    // Windows иногда отдаёт пустой mime для PDF — принимаем и по расширению
    const isPdf =
      file.type === "application/pdf" ||
      (file.type === "" && file.name.toLowerCase().endsWith(".pdf"));
    if (!isPdf) {
      onError("Это не PDF. Нужен файл учебника в формате PDF.");
      return;
    }
    setBusy(true);
    setPercent(0);
    try {
      const res = await fetch("/api/program/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, lang, newProject, projectTitle }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? `Сервер ответил ${res.status}`);
      }
      const { bookId, programId, uploadUrl } = await res.json();

      // XHR ради прогресса загрузки — fetch его не отдаёт
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", uploadUrl);
        xhr.setRequestHeader("Content-Type", "application/pdf");
        xhr.setRequestHeader("x-upsert", "true");
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setPercent(Math.round((e.loaded / e.total) * 100));
          }
        };
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(new Error(`Storage ответил ${xhr.status}`));
        xhr.onerror = () => reject(new Error("Обрыв загрузки файла"));
        xhr.send(file);
      });

      onUploaded({ bookId, programId, fileName: file.name });
    } catch (e) {
      onError(e instanceof Error ? e.message : "Не удалось загрузить файл");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-center gap-1 rounded-full bg-foreground/5 p-1 text-sm">
        {(
          [
            ["ru", "Книга на русском"],
            ["lt", "Книга на литовском"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setLang(value)}
            className={`flex-1 rounded-full px-4 py-2 transition-colors ${
              lang === value ? "bg-surface font-medium shadow-sm" : "text-foreground/70"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer.files[0];
          if (file) void handleFile(file);
        }}
        onClick={() => !busy && inputRef.current?.click()}
        className={`flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
          dragOver ? "border-accent bg-accent/5" : "border-foreground/20 bg-surface"
        }`}
      >
        {busy ? (
          <>
            <div className="h-2 w-full max-w-xs overflow-hidden rounded-full bg-foreground/10">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-3 text-sm text-foreground/70">Загружаю файл… {percent}%</p>
          </>
        ) : (
          <>
            <p className="font-heading text-lg font-semibold">Перетащи PDF учебника</p>
            <p className="mt-1 text-sm text-foreground/70">или нажми, чтобы выбрать файл</p>
          </>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleFile(file);
        }}
      />
    </div>
  );
}
