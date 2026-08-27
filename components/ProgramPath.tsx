"use client";

export type ChapterView = {
  id: number;
  position: number;
  title: string;
  grammar: string[];
  vocab_theme: string | null;
  source_refs: { bookId: number; note: string }[] | null;
  status: "new" | "generated" | "done";
};

export type BookView = { id: number; title: string; lang: "ru" | "lt" };

type Props = {
  chapters: ChapterView[];
  books: BookView[];
  onOpenChapter: (chapterId: number) => void;
};

export default function ProgramPath({ chapters, books, onOpenChapter }: Props) {
  const done = chapters.filter((c) => c.status === "done").length;
  const bookIndex = new Map(books.map((b, i) => [b.id, i + 1]));

  return (
    <div>
      <p className="mb-6 text-sm text-foreground/70">
        Пройдено {done} из {chapters.length}
      </p>
      <ol className="relative ml-4 border-l-2 border-accent/40">
        {chapters.map((chapter) => (
          <li key={chapter.id} className="relative mb-6 pl-8 last:mb-0">
            <span
              className={`absolute top-4 -left-[1.35rem] flex h-10 w-10 items-center justify-center rounded-full border-2 font-heading text-sm font-semibold ${
                chapter.status === "done"
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-accent/50 bg-surface text-foreground/70"
              }`}
              aria-hidden
            >
              {chapter.status === "done" ? "✓" : chapter.position}
            </span>
            <button
              type="button"
              onClick={() => onOpenChapter(chapter.id)}
              className="w-full rounded-2xl bg-surface p-5 text-left shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-heading text-lg font-semibold">{chapter.title}</h2>
                <span className="flex shrink-0 gap-1">
                  {(chapter.source_refs ?? []).map((ref) => (
                    <span
                      key={ref.bookId}
                      title={`${books.find((b) => b.id === ref.bookId)?.title ?? "книга"}: ${ref.note}`}
                      className="rounded-full bg-foreground/5 px-2 py-0.5 text-xs text-foreground/70"
                    >
                      кн. {bookIndex.get(ref.bookId) ?? "?"}
                    </span>
                  ))}
                </span>
              </div>
              {chapter.grammar.length > 0 && (
                <p className="mt-2 text-sm text-foreground/70">
                  {chapter.grammar.join(" · ")}
                </p>
              )}
              {chapter.vocab_theme && (
                <p className="mt-1 text-sm text-foreground/70 italic">
                  {chapter.vocab_theme}
                </p>
              )}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
