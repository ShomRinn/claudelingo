"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import AudioButton from "@/components/AudioButton";
import ChoiceExercise from "@/components/ChoiceExercise";
import InputTask from "@/components/InputTask";
import MatchGame from "@/components/MatchGame";
import Mascot from "@/components/Mascot";
import { checkLtAnswer } from "@/lib/typedReview";
import { pickMatchPairs, type MatchPair } from "@/lib/match";

type CardWord = {
  id: number;
  lemma: string;
  ru: string;
  example: string | null;
  audio_url: string | null;
  topic: string;
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; words: CardWord[] };

type View = "flip" | "test" | "write" | "match";

type ImportPreview = {
  topic: string;
  cards: { lt: string; ru: string; example?: string }[];
  existing: string[];
};

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const VIEW_TABS: [View, string][] = [
  ["flip", "Карточки"],
  ["test", "Тест"],
  ["write", "Письмо"],
  ["match", "Подбор"],
];

export default function CardsPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [topic, setTopic] = useState<string>("all");
  const [view, setView] = useState<View>("flip");

  const load = useCallback(async () => {
    const res = await fetch("/api/vocab").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить словарь." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", words: body.words as CardWord[] });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const words = useMemo(() => (state.phase === "ready" ? state.words : []), [state]);
  const topics = useMemo(() => {
    const seen: string[] = [];
    for (const w of words) if (!seen.includes(w.topic)) seen.push(w.topic);
    return seen;
  }, [words]);
  const filtered = useMemo(
    () => (topic === "all" ? words : words.filter((w) => w.topic === topic)),
    [words, topic],
  );
  const dictionary = useMemo(() => words.map((w) => w.lemma), [words]);

  // ---------- импорт ----------
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewFlipped, setPreviewFlipped] = useState(false);
  const [previewTopic, setPreviewTopic] = useState("");
  const [approving, setApproving] = useState(false);

  async function runImport() {
    if (importing) return;
    setImporting(true);
    setImportError(null);
    let res: Response | null;
    if (importFile) {
      const form = new FormData();
      form.append("file", importFile);
      res = await fetch("/api/cards/import", { method: "POST", body: form }).catch(() => null);
    } else {
      res = await fetch("/api/cards/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: importText }),
      }).catch(() => null);
    }
    setImporting(false);
    if (!res?.ok) {
      const body = await res?.json().catch(() => null);
      setImportError(body?.error ?? "Не удалось разобрать материал.");
      return;
    }
    const body = (await res.json()) as ImportPreview;
    setPreview(body);
    setPreviewTopic(body.topic);
    setPreviewIndex(0);
    setPreviewFlipped(false);
  }

  async function approveImport() {
    if (!preview || approving) return;
    setApproving(true);
    setImportError(null);
    const res = await fetch("/api/cards/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic: previewTopic, cards: preview.cards }),
    }).catch(() => null);
    setApproving(false);
    if (!res?.ok) {
      const body = await res?.json().catch(() => null);
      setImportError(body?.error ?? "Не удалось сохранить карточки.");
      return;
    }
    // свежий словарь + сразу открываем новую тему
    setPreview(null);
    setImportOpen(false);
    setImportText("");
    setImportFile(null);
    setState({ phase: "loading" });
    await load();
    setTopic(previewTopic.trim());
    setView("flip");
  }

  const previewCard = preview?.cards[previewIndex] ?? null;
  const newCount = preview
    ? preview.cards.filter((c) => !preview.existing.includes(c.lt)).length
    : 0;

  function chip(active: boolean): string {
    return `rounded-full px-3.5 py-2 text-xs font-medium transition-colors ${
      active
        ? "bg-accent text-accent-ink"
        : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10"
    }`;
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between">
          <Link href="/" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          <button
            type="button"
            onClick={() => setImportOpen((o) => !o)}
            className="rounded-lg bg-foreground/5 px-3 py-1.5 text-sm font-medium text-foreground/80 hover:bg-foreground/10"
          >
            {importOpen ? "Закрыть импорт" : "+ Импорт (PDF / текст)"}
          </button>
        </div>
        <h1 className="mt-2 font-heading text-3xl font-semibold">Карточки</h1>
        <p className="mt-1 text-xs text-foreground/70">
          Заучивание без интервалов: листай, переворачивай, проверяй себя. Повторения
          по расписанию — в «Тренировке дня».
        </p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Открываю словарь…" />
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

        {/* ---------- импорт ---------- */}
        {importOpen && !preview && (
          <div className="mt-5 rounded-2xl bg-surface p-5 shadow-sm">
            <h2 className="font-heading text-lg font-semibold">Импорт карточек</h2>
            <p className="mt-1 text-xs text-foreground/70">
              Вставь список слов в любом виде или приложи PDF — из материала соберутся
              карточки, ты их пролистаешь и подтвердишь.
            </p>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={5}
              placeholder={"namas - дом\nkatė кошка\nduona — хлеб…"}
              className="mt-3 w-full rounded-xl border border-foreground/15 bg-background p-3 text-sm"
            />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label className="cursor-pointer rounded-lg bg-foreground/5 px-3 py-2 text-sm font-medium text-foreground/80 hover:bg-foreground/10">
                {importFile ? `📄 ${importFile.name}` : "📄 Выбрать PDF"}
                <input
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                />
              </label>
              {importFile && (
                <button
                  type="button"
                  onClick={() => setImportFile(null)}
                  className="text-xs text-foreground/70 hover:text-foreground"
                >
                  убрать файл
                </button>
              )}
              <button
                type="button"
                disabled={importing || (!importFile && importText.trim().length === 0)}
                onClick={() => void runImport()}
                className="ml-auto rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-40"
              >
                {importing ? "Разбираю… до минуты" : "Разобрать материал"}
              </button>
            </div>
            {importError && <p className="mt-2 text-sm text-danger">{importError}</p>}
          </div>
        )}

        {/* ---------- предпросмотр импорта ---------- */}
        {preview && previewCard && (
          <div className="mt-5 rounded-2xl bg-surface p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <input
                value={previewTopic}
                onChange={(e) => setPreviewTopic(e.target.value)}
                className="w-full rounded-lg border border-foreground/15 bg-background px-3 py-1.5 font-heading text-lg font-semibold"
                aria-label="Название темы"
              />
              <span className="shrink-0 text-sm text-foreground/70">
                {previewIndex + 1} / {preview.cards.length}
              </span>
            </div>

            <div
              className="flip-scene mx-auto mt-4 h-52 w-full cursor-pointer select-none"
              onClick={() => setPreviewFlipped((f) => !f)}
            >
              <div className={`flip-inner ${previewFlipped ? "is-flipped" : ""}`}>
                <div className="flip-face border border-foreground/10 shadow-sm">
                  <p className="font-heading text-3xl font-semibold">{previewCard.lt}</p>
                  {preview.existing.includes(previewCard.lt) && (
                    <p className="text-xs text-accent">уже есть в словаре — будет пропущена</p>
                  )}
                  <p className="text-xs text-foreground/50">тапни, чтобы перевернуть</p>
                </div>
                <div className="flip-face flip-face--back border border-accent/30 shadow-sm">
                  <p className="font-heading text-2xl font-semibold">{previewCard.ru}</p>
                  {previewCard.example && (
                    <p className="px-4 text-center text-sm text-foreground/70 italic">
                      {previewCard.example}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setPreviewIndex((i) => (i - 1 + preview.cards.length) % preview.cards.length);
                  setPreviewFlipped(false);
                }}
                className="rounded-full bg-foreground/5 px-4 py-2 hover:bg-foreground/10"
                aria-label="Предыдущая"
              >
                ←
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewIndex((i) => (i + 1) % preview.cards.length);
                  setPreviewFlipped(false);
                }}
                className="rounded-full bg-foreground/5 px-4 py-2 hover:bg-foreground/10"
                aria-label="Следующая"
              >
                →
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={approving || newCount === 0 || previewTopic.trim().length === 0}
                onClick={() => void approveImport()}
                className="flex-1 rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
              >
                {approving
                  ? "Сохраняю…"
                  : `Сохранить ${newCount} ${newCount === 1 ? "карточку" : newCount < 5 ? "карточки" : "карточек"}`}
              </button>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-xl bg-foreground/5 px-4 py-3 font-medium text-foreground/70 hover:bg-foreground/10"
              >
                Отмена
              </button>
            </div>
            {newCount === 0 && (
              <p className="mt-2 text-sm text-foreground/70">
                Все эти карточки уже есть в словаре.
              </p>
            )}
            {importError && <p className="mt-2 text-sm text-danger">{importError}</p>}
          </div>
        )}

        {/* ---------- колода ---------- */}
        {state.phase === "ready" && !preview && (
          <>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setTopic("all")} className={chip(topic === "all")}>
                Все · {words.length}
              </button>
              {topics.map((t) => (
                <button key={t} type="button" onClick={() => setTopic(t)} className={chip(topic === t)}>
                  {t.length > 32 ? t.slice(0, 32) + "…" : t} ·{" "}
                  {words.filter((w) => w.topic === t).length}
                </button>
              ))}
            </div>

            <div className="mt-4 flex gap-1.5">
              {VIEW_TABS.map(([v, label]) => (
                <button key={v} type="button" onClick={() => setView(v)} className={chip(view === v)}>
                  {label}
                </button>
              ))}
            </div>

            {filtered.length === 0 && (
              <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
                <div className="flex justify-center">
                  <Mascot mood="idle" size={100} />
                </div>
                <p className="mt-3 text-sm text-foreground/70">
                  В этой теме пока нет слов. Импортируй карточки или открой урок.
                </p>
              </div>
            )}

            {filtered.length > 0 && (
              <DeckSession
                key={`${topic}:${view}:${filtered.length}`}
                view={view}
                cards={filtered}
                allWords={words}
                dictionary={dictionary}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}

/**
 * Сессия одной колоды в одном режиме. Монтируется заново по key при смене
 * темы/режима — состояние инициализируется в useState, без эффектов.
 */
function DeckSession({
  view,
  cards,
  allWords,
  dictionary,
}: {
  view: View;
  cards: CardWord[];
  allWords: CardWord[];
  dictionary: string[];
}) {
  // тест и письмо всегда вперемешку; флип — в исходном порядке
  const [deck, setDeck] = useState<CardWord[]>(() =>
    view === "flip" ? cards : shuffled(cards),
  );
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [matchPairs, setMatchPairs] = useState<MatchPair[]>(() => pickMatchPairs(cards));
  const [matchRounds, setMatchRounds] = useState(0);

  const card = deck[index] ?? null;

  function restart(mix: boolean) {
    setDeck(mix ? shuffled(cards) : cards);
    setIndex(0);
    setFlipped(false);
    setScore(0);
    setFinished(false);
  }

  const goTo = useCallback(
    (next: number) => {
      if (deck.length === 0) return;
      setIndex(((next % deck.length) + deck.length) % deck.length);
      setFlipped(false);
    },
    [deck.length],
  );

  // клавиатура в режиме карточек: ← → листают, пробел переворачивает
  useEffect(() => {
    if (view !== "flip") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(index + 1);
      else if (e.key === "ArrowLeft") goTo(index - 1);
      else if (e.key === " ") {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, index, goTo]);

  /** Варианты для теста: перевод карточки + 3 чужих перевода. */
  const testExercise = useMemo(() => {
    if (!card) return null;
    const others = shuffled(
      allWords.filter((w) => w.id !== card.id && w.ru !== card.ru),
    ).slice(0, 3);
    const options = shuffled([card.ru, ...others.map((w) => w.ru)]);
    return { question: card.lemma, options, correct: options.indexOf(card.ru) };
  }, [card, allWords]);

  function advance(ok: boolean) {
    if (ok) setScore((s) => s + 1);
    if (index + 1 >= deck.length) setFinished(true);
    else setIndex((i) => i + 1);
  }

  return (
    <>
      {/* режим: флип-карточки */}
      {view === "flip" && card && (
        <div className="mt-5">
          <div
            className="flip-scene mx-auto h-60 w-full cursor-pointer select-none"
            onClick={() => setFlipped((f) => !f)}
          >
            <div className={`flip-inner ${flipped ? "is-flipped" : ""}`}>
              <div className="flip-face border border-foreground/10 shadow-sm">
                <p className="font-heading text-4xl font-semibold">{card.lemma}</p>
                <AudioButton wordId={card.id} text={card.lemma} />
                <p className="text-xs text-foreground/50">тапни, чтобы перевернуть</p>
              </div>
              <div className="flip-face flip-face--back border border-accent/30 shadow-sm">
                <p className="font-heading text-3xl font-semibold">{card.ru}</p>
                {card.example && (
                  <p className="px-4 text-center text-sm text-foreground/70 italic">
                    {card.example}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => goTo(index - 1)}
              className="rounded-full bg-foreground/5 px-5 py-2.5 text-lg hover:bg-foreground/10"
              aria-label="Предыдущая карточка"
            >
              ←
            </button>
            <span className="min-w-16 text-center text-sm text-foreground/70">
              {index + 1} / {deck.length}
            </span>
            <button
              type="button"
              onClick={() => goTo(index + 1)}
              className="rounded-full bg-foreground/5 px-5 py-2.5 text-lg hover:bg-foreground/10"
              aria-label="Следующая карточка"
            >
              →
            </button>
          </div>
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={() => restart(true)}
              className="text-sm text-foreground/70 hover:text-foreground"
            >
              🔀 Перемешать
            </button>
          </div>
        </div>
      )}

      {/* режим: тест (выбор перевода) */}
      {view === "test" && !finished && card && testExercise && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between text-sm text-foreground/70">
            <span>Выбери перевод</span>
            <span>
              {index + 1} / {deck.length}
            </span>
          </div>
          <div key={`${card.id}-${index}`} className="card-enter rounded-2xl bg-surface p-6 shadow-sm">
            <ChoiceExercise exercise={testExercise} onNext={advance} />
          </div>
        </div>
      )}

      {/* режим: письмо (ru → lt) */}
      {view === "write" && !finished && card && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between text-sm text-foreground/70">
            <span>Напиши по-литовски</span>
            <span>
              {index + 1} / {deck.length}
            </span>
          </div>
          <div key={`${card.id}-${index}`} className="card-enter rounded-2xl bg-surface p-6 shadow-sm">
            <InputTask
              header="Переведи на литовский"
              prompt={<p className="font-heading text-3xl font-semibold">{card.ru}</p>}
              placeholder="žodis…"
              check={(input) => checkLtAnswer(input, card.lemma, { dictionary })}
              correctDisplay={card.lemma}
              onNext={(v) => advance(v !== "wrong")}
            />
          </div>
        </div>
      )}

      {/* итог теста/письма */}
      {(view === "test" || view === "write") && finished && (
        <div className="mt-6 rounded-2xl bg-surface p-8 text-center shadow-sm">
          <div className="flex justify-center">
            <Mascot mood={score === deck.length ? "cheer" : "happy"} size={100} />
          </div>
          <p className="mt-2 font-heading text-2xl font-semibold">
            {score} из {deck.length}
          </p>
          <button
            type="button"
            onClick={() => restart(true)}
            className="mt-5 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
          >
            Ещё раз
          </button>
        </div>
      )}

      {/* режим: подбор пар */}
      {view === "match" && cards.length >= 3 && matchPairs.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between text-sm text-foreground/70">
            <span>Соедини пары</span>
            <span>раундов пройдено: {matchRounds}</span>
          </div>
          <MatchGame
            key={matchRounds}
            pairs={matchPairs}
            onDone={() => {
              setMatchRounds((r) => r + 1);
              setMatchPairs(pickMatchPairs(shuffled(cards)));
            }}
          />
        </div>
      )}
      {view === "match" && cards.length < 3 && (
        <p className="mt-5 text-sm text-foreground/70">
          Для «Подбора» нужно хотя бы 3 слова в теме.
        </p>
      )}
    </>
  );
}
