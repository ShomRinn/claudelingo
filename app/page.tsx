"use client";

import { useState } from "react";
import PdfDrop, { type UploadedBook } from "@/components/PdfDrop";

export default function Home() {
  const [error, setError] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<UploadedBook | null>(null);

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="rounded-2xl bg-surface p-10 shadow-sm">
          <p className="text-sm font-medium tracking-wide text-accent uppercase">
            Lietuvių treniruoklis
          </p>
          <h1 className="mt-2 font-heading text-3xl font-semibold">
            Начнём с учебника
          </h1>
          <p className="mt-3 mb-6 text-foreground/70">
            Загрузи PDF — я разберу его на темы и построю программу занятий.
          </p>
          <PdfDrop
            onUploaded={(book) => {
              setUploaded(book);
              setError(null);
            }}
            onError={(message) => setError(message)}
          />
          {error && <p className="mt-4 text-sm text-danger">{error}</p>}
          {uploaded && (
            <p className="mt-4 text-sm text-success">
              «{uploaded.fileName}» загружен (книга №{uploaded.bookId}). Анализ —
              на следующем шаге.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
