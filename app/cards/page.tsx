"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import AudioButton from "@/components/AudioButton";
import ChoiceExercise from "@/components/ChoiceExercise";
import InputTask from "@/components/InputTask";
import MatchGame from "@/components/MatchGame";
import Mascot from "@/components/Mascot";
import TopicPicker from "@/components/TopicPicker";
import { checkLtAnswer } from "@/lib/typedReview";
import { pickMatchPairs, type MatchPair } from "@/lib/match";

type CardWord = {
  id: number;
  lemma: string;
  ru: string;
  example: string | null;
  audio_url: string | null;
  topic: string;
  /** слово из урока: тема — название главы, удаление необратимо */
  from_lesson: boolean;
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

/** Через сколько карточных заданий вставлять раунд подбора в смешанной сессии. */
const MATCH_EVERY = 5;

export default function CardsPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  // пустое множество тем = «Все»; режимов выбрано всегда хотя бы один
  const [selectedTopics, setSelectedTopics] = useState<Set<string>>(new Set());
  const [views, setViews] = useState<Set<View>>(new Set(["flip"]));
  const [manage, setManage] = useState(false);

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
  // удалённая или переименованная тема не должна оставаться в выборе:
  // иначе колода молча становится пустой
  const activeTopics = useMemo(
    () => new Set([...selectedTopics].filter((t) => topics.includes(t))),
    [selectedTopics, topics],
  );
  const filtered = useMemo(
    () =>
      activeTopics.size === 0 ? words : words.filter((w) => activeTopics.has(w.topic)),
    [words, activeTopics],
  );
  const dictionary = useMemo(() => words.map((w) => w.lemma), [words]);

  function toggleView(v: View) {
    setViews((prev) => {
      if (prev.has(v) && prev.size === 1) return prev; // последний не снимаем
      const next = new Set(prev);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      return next;
    });
  }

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
    setSelectedTopics(new Set([previewTopic.trim()]));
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

  const sessionKey = `${[...activeTopics].sort().join("|")}::${[...views].sort().join("|")}::${filtered.length}`;

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between gap-2">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          <span className="flex gap-2">
            <button
              type="button"
              onClick={() => setManage((m) => !m)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                manage
                  ? "bg-accent text-accent-ink"
                  : "bg-foreground/5 text-foreground/80 hover:bg-foreground/10"
              }`}
            >
              {manage ? "Готово" : "✎ Правка"}
            </button>
            <button
              type="button"
              onClick={() => setImportOpen((o) => !o)}
              className="rounded-lg bg-foreground/5 px-3 py-1.5 text-sm font-medium text-foreground/80 hover:bg-foreground/10"
            >
              {importOpen ? "Закрыть импорт" : "+ Импорт"}
            </button>
          </span>
        </div>
        <h1 className="mt-2 font-heading text-3xl font-semibold">Карточки</h1>
        <p className="mt-1 text-xs text-foreground/70">
          Заучивание без интервалов: отметь темы и режимы галочками — задания
          перемешаются. Повторения по расписанию — в «Тренировке дня».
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

        {/* ---------- правка тем и слов ---------- */}
        {state.phase === "ready" && manage && !preview && (
          <ManagePanel words={words} topics={topics} onChanged={() => void load()} />
        )}

        {/* ---------- колода ---------- */}
        {state.phase === "ready" && !preview && !manage && (
          <>
            <TopicPicker
              topics={topics.map((t) => ({
                name: t,
                count: words.filter((w) => w.topic === t).length,
              }))}
              selected={activeTopics}
              multi
              onChange={setSelectedTopics}
            />

            <div className="mt-3 flex flex-wrap gap-1.5">
              {VIEW_TABS.map(([v, label]) => (
                <button key={v} type="button" onClick={() => toggleView(v)} className={chip(views.has(v))}>
                  {views.has(v) ? "✓ " : ""}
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
                key={sessionKey}
                views={[...views]}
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

// ---------------------------------------------------------------------------

/** Элемент смешанной очереди: карточка в конкретном режиме или раунд подбора. */
type QueueItem =
  | { kind: "card"; card: CardWord; mode: "flip" | "test" | "write" }
  | { kind: "match" };

/**
 * Сессия одной колоды. Монтируется заново по key при смене тем/режимов —
 * состояние инициализируется в useState, без эффектов. Один режим «Карточки» —
 * свободное листание; несколько режимов — перемешанная очередь заданий.
 */
function DeckSession({
  views,
  cards,
  allWords,
  dictionary,
}: {
  views: View[];
  cards: CardWord[];
  allWords: CardWord[];
  dictionary: string[];
}) {
  const flipOnly = views.length === 1 && views[0] === "flip";
  const matchOnly = views.length === 1 && views[0] === "match";
  const matchUsable = cards.length >= 3;

  // --- свободное листание (только «Карточки») ---
  const [deck, setDeck] = useState<CardWord[]>(() => cards);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // --- смешанная очередь ---
  const [queue, setQueue] = useState<QueueItem[]>(() =>
    buildQueue(cards, views, matchUsable),
  );
  const [qIndex, setQIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  // --- подбор ---
  const [matchPairs, setMatchPairs] = useState<MatchPair[]>(() =>
    matchUsable ? pickMatchPairs(cards) : [],
  );
  const [matchRounds, setMatchRounds] = useState(0);

  const gradable = useMemo(
    () => queue.filter((i) => i.kind === "card" && i.mode !== "flip").length,
    [queue],
  );

  function restartFree(mix: boolean) {
    setDeck(mix ? shuffled(cards) : cards);
    setIndex(0);
    setFlipped(false);
  }

  function restartQueue() {
    setQueue(buildQueue(cards, views, matchUsable));
    setQIndex(0);
    setScore(0);
    setFinished(false);
    setFlipped(false);
  }

  const goTo = useCallback(
    (next: number) => {
      if (deck.length === 0) return;
      setIndex(((next % deck.length) + deck.length) % deck.length);
      setFlipped(false);
    },
    [deck.length],
  );

  // клавиатура в свободном листании: ← → листают, пробел переворачивает
  useEffect(() => {
    if (!flipOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(index + 1);
      else if (e.key === "ArrowLeft") goTo(index - 1);
      else if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flipOnly, index, goTo]);

  const item = queue[qIndex] ?? null;

  /** Пары текущего раунда подбора — стабильны, пока не сменится позиция. */
  const queuePairs = useMemo(
    () => (item?.kind === "match" ? pickMatchPairs(shuffled(cards)) : []),
    // пересобираем только на новой позиции очереди
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qIndex, item?.kind],
  );

  /** Варианты для теста: перевод карточки + 3 чужих перевода. */
  const testExercise = useMemo(() => {
    if (!item || item.kind !== "card" || item.mode !== "test") return null;
    const card = item.card;
    const others = shuffled(
      allWords.filter((w) => w.id !== card.id && w.ru !== card.ru),
    ).slice(0, 3);
    const options = shuffled([card.ru, ...others.map((w) => w.ru)]);
    return { question: card.lemma, options, correct: options.indexOf(card.ru) };
  }, [item, allWords]);

  function advance(countScore: boolean, ok: boolean) {
    if (countScore && ok) setScore((s) => s + 1);
    setFlipped(false);
    if (qIndex + 1 >= queue.length) setFinished(true);
    else setQIndex((i) => i + 1);
  }

  // ---------- рендер: свободное листание ----------
  if (flipOnly) {
    const card = deck[index] ?? null;
    if (!card) return null;
    return (
      <div className="mt-5">
        <FlipCard card={card} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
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
            onClick={() => restartFree(true)}
            className="text-sm text-foreground/70 hover:text-foreground"
          >
            🔀 Перемешать
          </button>
        </div>
      </div>
    );
  }

  // ---------- рендер: только подбор ----------
  if (matchOnly) {
    if (!matchUsable) {
      return (
        <p className="mt-5 text-sm text-foreground/70">
          Для «Подбора» нужно хотя бы 3 слова в выбранных темах.
        </p>
      );
    }
    return (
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
    );
  }

  // ---------- рендер: смешанная очередь ----------
  if (finished) {
    return (
      <div className="mt-6 rounded-2xl bg-surface p-8 text-center shadow-sm">
        <div className="flex justify-center">
          <Mascot mood={gradable > 0 && score === gradable ? "cheer" : "happy"} size={100} />
        </div>
        <p className="mt-2 font-heading text-2xl font-semibold">
          {gradable > 0 ? `${score} из ${gradable}` : "Готово!"}
        </p>
        {gradable > 0 && (
          <p className="mt-1 text-sm text-foreground/70">
            оценивались тест и письмо; просмотры карточек — без оценки
          </p>
        )}
        <button
          type="button"
          onClick={restartQueue}
          className="mt-5 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
        >
          Ещё раз
        </button>
      </div>
    );
  }
  if (!item) return null;

  return (
    <div className="mt-5">
      <div className="mb-2 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/10">
          <div
            className="h-full rounded-full bg-accent transition-all"
            style={{ width: `${(qIndex / queue.length) * 100}%` }}
          />
        </div>
        <span className="text-sm text-foreground/70">
          {qIndex + 1} / {queue.length}
        </span>
      </div>

      {item.kind === "match" ? (
        <div>
          <p className="mb-2 text-sm text-foreground/70">Соедини пары</p>
          {/* пары фиксируются на позицию очереди: пересоздание в рендере
              перетасовало бы плитки прямо во время раунда */}
          <MatchGame key={qIndex} pairs={queuePairs} onDone={() => advance(false, true)} />
        </div>
      ) : item.mode === "flip" ? (
        <div>
          <FlipCard
            card={item.card}
            flipped={flipped}
            onFlip={() => setFlipped((f) => !f)}
          />
          <button
            type="button"
            onClick={() => advance(false, true)}
            className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
          >
            Дальше
          </button>
        </div>
      ) : item.mode === "test" && testExercise ? (
        <div key={qIndex} className="card-enter rounded-2xl bg-surface p-6 shadow-sm">
          <ChoiceExercise exercise={testExercise} onNext={(ok) => advance(true, ok)} />
        </div>
      ) : (
        <div key={qIndex} className="card-enter rounded-2xl bg-surface p-6 shadow-sm">
          <InputTask
            header="Переведи на литовский"
            prompt={<p className="font-heading text-3xl font-semibold">{item.card.ru}</p>}
            placeholder="žodis…"
            check={(input) => checkLtAnswer(input, item.card.lemma, { dictionary })}
            correctDisplay={item.card.lemma}
            onNext={(v) => advance(true, v !== "wrong")}
          />
        </div>
      )}
    </div>
  );
}

/** Очередь смешанной сессии: карточки в случайных из выбранных режимов + подбор. */
function buildQueue(cards: CardWord[], views: View[], matchUsable: boolean): QueueItem[] {
  const cardModes = views.filter((v): v is "flip" | "test" | "write" => v !== "match");
  const withMatch = views.includes("match") && matchUsable;
  const items: QueueItem[] = shuffled(cards).map((card) => ({
    kind: "card",
    card,
    mode: cardModes.length > 0
      ? cardModes[Math.floor(Math.random() * cardModes.length)]
      : "flip",
  }));
  if (!withMatch) return items;
  if (cardModes.length === 0) return [{ kind: "match" }];
  const out: QueueItem[] = [];
  items.forEach((it, i) => {
    out.push(it);
    if ((i + 1) % MATCH_EVERY === 0) out.push({ kind: "match" });
  });
  if (items.length % MATCH_EVERY !== 0) out.push({ kind: "match" });
  return out;
}

function FlipCard({
  card,
  flipped,
  onFlip,
}: {
  card: CardWord;
  flipped: boolean;
  onFlip: () => void;
}) {
  return (
    <div
      className="flip-scene mx-auto h-60 w-full cursor-pointer select-none"
      onClick={onFlip}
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
  );
}

// ---------------------------------------------------------------------------

/** Правка: переименование/удаление тем, редактирование/удаление слов. */
function ManagePanel({
  words,
  topics,
  onChanged,
}: {
  words: CardWord[];
  topics: string[];
  onChanged: () => void;
}) {
  const [openTopic, setOpenTopic] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState({ lemma: "", ru: "", example: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(url: string, init: RequestInit): Promise<boolean> {
    setBusy(true);
    setError(null);
    const res = await fetch(url, init).catch(() => null);
    setBusy(false);
    if (!res || (res.status !== 200 && res.status !== 204)) {
      const body = await res?.json().catch(() => null);
      setError(body?.error ?? "Не получилось. Попробуй ещё раз.");
      return false;
    }
    return true;
  }

  async function renameTopic(topic: string) {
    const newName = renameValue.trim();
    if (!newName || newName === topic) {
      setRenaming(null);
      return;
    }
    const ok = await call("/api/topics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "rename", topic, newName }),
    });
    if (ok) {
      setRenaming(null);
      onChanged();
    }
  }

  async function deleteTopic(topic: string, count: number, fromLesson: boolean) {
    const message = fromLesson
      ? `«${topic}» — тема урока. Удалить все ${count} слов вместе с прогрессом? Урок останется, но слова в него не вернутся.`
      : `Удалить тему «${topic}» и все её ${count} слов вместе с прогрессом?`;
    if (!confirm(message)) return;
    const ok = await call("/api/topics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", topic }),
    });
    if (ok) onChanged();
  }

  async function saveWord(id: number) {
    const ok = await call(`/api/words/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    });
    if (ok) {
      setEditingId(null);
      onChanged();
    }
  }

  async function deleteWord(w: CardWord) {
    if (!confirm(`Удалить слово «${w.lemma}» вместе с прогрессом?`)) return;
    const ok = await call(`/api/words/${w.id}`, { method: "DELETE" });
    if (ok) onChanged();
  }

  return (
    <div className="mt-5 space-y-3">
      {error && (
        <p className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      )}
      {topics.map((t) => {
        const inTopic = words.filter((w) => w.topic === t);
        const fromLesson = inTopic.some((w) => w.from_lesson);
        const open = openTopic === t;
        return (
          <div key={t} className="rounded-2xl bg-surface p-4 shadow-sm">
            <div className="flex items-center gap-2">
              {renaming === t ? (
                <>
                  <input
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    className="w-full rounded-lg border border-foreground/15 bg-background px-3 py-1.5 text-sm font-medium"
                    aria-label="Новое название темы"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void renameTopic(t)}
                    className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-40"
                  >
                    Сохранить
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenaming(null)}
                    className="shrink-0 text-sm text-foreground/70"
                  >
                    Отмена
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setOpenTopic(open ? null : t)}
                    className="flex w-full items-center justify-between gap-2 text-left"
                  >
                    <span className="font-medium">
                      {t}
                      {fromLesson && (
                        <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent-deep">
                          из урока
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-sm text-foreground/70">
                      {inTopic.length} {open ? "▴" : "▾"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenaming(t);
                      setRenameValue(t);
                    }}
                    aria-label={`Переименовать тему ${t}`}
                    className="shrink-0 rounded-lg px-2 py-1 hover:bg-foreground/5"
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void deleteTopic(t, inTopic.length, fromLesson)}
                    aria-label={`Удалить тему ${t}`}
                    className="shrink-0 rounded-lg px-2 py-1 text-danger hover:bg-danger/10"
                  >
                    🗑
                  </button>
                </>
              )}
            </div>

            {open && (
              <ul className="mt-3 space-y-2 border-t border-foreground/10 pt-3">
                {inTopic.map((w) => (
                  <li key={w.id} className="rounded-xl bg-background/60 p-3">
                    {editingId === w.id ? (
                      <div className="space-y-2">
                        <div className="flex gap-2">
                          <input
                            value={draft.lemma}
                            onChange={(e) => setDraft((d) => ({ ...d, lemma: e.target.value }))}
                            className="w-1/2 rounded-lg border border-foreground/15 bg-background px-2 py-1.5 text-sm"
                            aria-label="Литовское слово"
                          />
                          <input
                            value={draft.ru}
                            onChange={(e) => setDraft((d) => ({ ...d, ru: e.target.value }))}
                            className="w-1/2 rounded-lg border border-foreground/15 bg-background px-2 py-1.5 text-sm"
                            aria-label="Перевод"
                          />
                        </div>
                        <input
                          value={draft.example}
                          onChange={(e) => setDraft((d) => ({ ...d, example: e.target.value }))}
                          placeholder="пример (лит. — рус.), можно пусто"
                          className="w-full rounded-lg border border-foreground/15 bg-background px-2 py-1.5 text-sm"
                          aria-label="Пример"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy || !draft.lemma.trim() || !draft.ru.trim()}
                            onClick={() => void saveWord(w.id)}
                            className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-40"
                          >
                            Сохранить
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="text-sm text-foreground/70"
                          >
                            Отмена
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="w-full text-sm">
                          <span className="font-medium">{w.lemma}</span>
                          <span className="text-foreground/70"> — {w.ru}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(w.id);
                            setDraft({ lemma: w.lemma, ru: w.ru, example: w.example ?? "" });
                          }}
                          aria-label={`Редактировать ${w.lemma}`}
                          className="shrink-0 rounded-lg px-2 py-1 hover:bg-foreground/5"
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void deleteWord(w)}
                          aria-label={`Удалить ${w.lemma}`}
                          className="shrink-0 rounded-lg px-2 py-1 text-danger hover:bg-danger/10"
                        >
                          🗑
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
