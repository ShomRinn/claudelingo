"use client";

import { useRef, useState } from "react";

export type UploadedBook = { bookId: number; programId?: number; fileName: string };

type Props = {
  /** все выбранные книги загружены (порядок сохранён) */
  onUploaded: (books: UploadedBook[]) => void;
  onError: (message: string) => void;
  /** первая книга открывает новый проект, остальные вливаются в него */
  newProject?: boolean;
  /** название нового проекта (по умолчанию — имя первого файла) */
  projectTitle?: string;
  /** изучаемый язык нового проекта */
  targetLang?: string;
  /** язык объяснений нового проекта */
  teachingLang?: "ru" | "en";
  /** можно выбрать несколько PDF за раз */
  multiple?: boolean;
};

export default function PdfDrop({
  onUploaded,
  onError,
  newProject,
  projectTitle,
  targetLang,
  teachingLang,
  multiple,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState(0);
  const [fileLabel, setFileLabel] = useState("");

  async function uploadOne(
    file: File,
    opts: { newProject: boolean; programId?: number },
  ): Promise<UploadedBook> {
    const res = await fetch("/api/program/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: file.name,
        newProject: opts.newProject,
        programId: opts.programId,
        projectTitle,
        targetLang,
        teachingLang,
      }),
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

    return { bookId, programId, fileName: file.name };
  }

  async function handleFiles(fileList: FileList | File[]) {
    const files = [...fileList].filter(
      (file) =>
        file.type === "application/pdf" ||
        // Windows иногда отдаёт пустой mime для PDF — принимаем по расширению
        (file.type === "" && file.name.toLowerCase().endsWith(".pdf")),
    );
    if (files.length === 0) {
      onError("Это не PDF. Нужен файл учебника в формате PDF.");
      return;
    }
    setBusy(true);
    setPercent(0);
    try {
      const books: UploadedBook[] = [];
      for (let i = 0; i < files.length; i++) {
        setFileLabel(files.length > 1 ? `${i + 1}/${files.length}: ${files[i].name}` : "");
        setPercent(0);
        const first = i === 0;
        books.push(
          await uploadOne(files[i], {
            newProject: Boolean(newProject && first),
            programId: books[0]?.programId,
          }),
        );
      }
      onUploaded(books);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Не удалось загрузить файл");
    } finally {
      setBusy(false);
      setFileLabel("");
    }
  }

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files.length > 0) void handleFiles(e.dataTransfer.files);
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
            <p className="mt-3 text-sm text-foreground/70">
              Загружаю {fileLabel || "файл"}… {percent}%
            </p>
          </>
        ) : (
          <>
            <p className="font-heading text-lg font-semibold">
              {multiple ? "Перетащи PDF учебников (можно несколько)" : "Перетащи PDF учебника"}
            </p>
            <p className="mt-1 text-sm text-foreground/70">
              или нажми, чтобы выбрать {multiple ? "файлы" : "файл"}
            </p>
          </>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length > 0) void handleFiles(files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
