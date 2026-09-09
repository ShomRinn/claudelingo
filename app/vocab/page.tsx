"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import TopicPicker from "@/components/TopicPicker";
import SessionSettings from "@/components/SessionSettings";
import { SessionBanners, type StrictBlock } from "@/components/SessionNav";
import { loadStrictMode, saveStrictMode } from "@/lib/strictMode";
import Mascot from "@/components/Mascot";
import Confetti from "@/components/Confetti";
import AudioButton from "@/components/AudioButton";
import type { SrsRating } from "@/lib/srs";
import { damerauLevenshtein, diffLetters, type TypedVerdict } from "@/lib/answer";
import { checkLtAnswer, checkRuAnswer, verdictToRating } from "@/lib/typedReview";
import InputTask from "@/components/InputTask";
import ChoiceExercise from "@/components/ChoiceExercise";
import WordIntro from "@/components/WordIntro";
import { buildTranslationChoice } from "@/lib/choiceOptions";
import { playCorrectSound } from "@/lib/sound";
import { loadModeHistory, pickReviewMode, saveModeHistory, type ReviewMode } from "@/lib/modeScheduler";
import { blankLemmaForm, splitExample, usefulExample } from "@/lib/wordCloze";
import { planSessionWords, type DailyWord } from "@/lib/daily";
import {
  accuracyOf,
  isLearned,
  LEARNED_STREAK,
  LEARNED_STREAK_STRONG,
  streakToLearn,
} from "@/lib/learned";
import { scrollToTask } from "@/lib/scrollToTask";
import {
  advanceSession,
  buildGraduatedQueue,
  currentItem,
  GRADUATION_MODES,
  isDone,
  NEW_WORDS_PER_SESSION,
  remainingCount,
  type Session,
  type ShowItem,
} from "@/lib/session";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type ClientSettings,
} from "@/lib/clientSettings";

type VocabWord = {
  id: number;
  lemma: string;
  ru: string;
  example: string | null;
  audio_url: string | null;
  has_table: boolean;
  state: string;
  /** FSRS-стабильность в днях: по ней строится расписание повторений */
  stability: number | null;
  reps: number;
  /** счётчики статуса «выучено»: ответы, верные ответы и серия подряд */
  answers_total: number;
  answers_correct: number;
  correct_streak: number;
  topic: string;
};



type Show = ShowItem<VocabWord> & { schedMode?: ReviewMode };

/** Карточка словаря в терминах планировщика сессии. */
function toPlanWord(w: VocabWord & { due_at?: string }): DailyWord {
  return {
    id: w.id,
    lemma: w.lemma,
    ru: w.ru,
    pos: null,
    morphology: null,
    example: w.example,
    audioUrl: w.audio_url,
    state: w.state,
    reps: w.reps,
    answers_total: w.answers_total,
    answers_correct: w.answers_correct,
    correct_streak: w.correct_streak,
    due: w.due_at ? new Date(w.due_at).getTime() <= Date.now() : true,
    topic: w.topic,
  };
}

type VocabStats = {
  total: number;
  learned: number;
  inProgress: number;
  due: number;
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | {
      phase: "ready";
      session: Session<Show>;
      stats: VocabStats;
      dictionary: string[];
      /** все due-слова без фильтра — для пересборки при смене темы */
      due: VocabWord[];
      /** весь словарь ученика — список под очередью, чтобы слова были видны всегда */
      all: (VocabWord & { due_at: string })[];
      /** момент загрузки — стабильное «сейчас» для подписей списка */
      loadedAt: number;
      topics: string[];
      topic: string;
    };

/** Выбор «учить по теме или все вместе» переживает перезаход. */
const TOPIC_STORAGE_KEY = "vocab-topic-v1";

function filterByTopic(due: VocabWord[], topic: string): VocabWord[] {
  return topic === "all" ? due : due.filter((w) => w.topic === topic);
}

type Direction = "lt_ru" | "ru_lt";

/** Сессия переживает F5: порядок очереди и relearning-метки — в localStorage. */
const SESSION_STORAGE_KEY = "vocab-session-v1";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

type SavedShow = {
  id: number;
  wordId: number;
  mode: Show["mode"];
  stage: number | null;
  final: boolean;
};

function persistSession(session: Session<Show> | null) {
  try {
    if (!session || session.queue.length === 0) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({
          shows: session.queue.map(
            (s): SavedShow => ({
              id: s.id,
              wordId: s.word.id,
              mode: s.mode,
              stage: s.stage,
              final: s.final,
            }),
          ),
          relearningIds: session.relearningIds,
          savedAt: Date.now(),
        }),
      );
    }
  } catch {
    // localStorage может быть недоступен — сессия просто не переживёт F5
  }
}

/** Пропуск в примере слова — материал для режима cloze (шаг 51). */
function clozeOf(w: VocabWord): { sentence: string; ru: string; answer: string } | null {
  if (!w.example) return null;
  const split = splitExample(w.example);
  if (!split) return null;
  const b = blankLemmaForm(split.lt, w.lemma);
  return b ? { sentence: b.sentence, ru: split.ru, answer: b.answer } : null;
}

/** Планировщик режимов (шаг 51): обычным показам — режим по истории. */
function scheduleModes(queue: Show[]): Show[] {
  const history = loadModeHistory();
  return queue.map((s) =>
    s.mode
      ? s
      : {
          ...s,
          schedMode: pickReviewMode({
            reps: s.word.reps ?? 0,
            lastMode: history[s.word.id] ?? null,
            hasAudio: Boolean(s.word.audio_url),
            hasCloze: clozeOf(s.word) !== null,
          }),
        },
  );
}

/**
 * Свежая градуированная очередь. Новые слова входят по мере выучивания
 * прежних (не по календарю), а выученное изредка возвращается на проверку.
 */
function freshQueue(due: VocabWord[], limit: number): Session<Show> {
  const plan = planSessionWords(due.map(toPlanWord), { limit });
  const byId = new Map(due.map((w) => [w.id, w]));
  const pick = (list: { id: number }[]) =>
    list.map((w) => byId.get(w.id)).filter((w): w is VocabWord => Boolean(w));
  return {
    queue: scheduleModes(
      buildGraduatedQueue([...pick(plan.reviews), ...pick(plan.revision)], pick(plan.fresh)),
    ),
    relearningIds: [],
  };
}

function restoreSession(due: VocabWord[], limit: number): Session<Show> {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as {
        shows?: SavedShow[];
        relearningIds: number[];
        savedAt: number;
      };
      if (saved.shows && Date.now() - saved.savedAt < SESSION_TTL_MS) {
        const byId = new Map(due.map((w) => [w.id, w]));
        const restored = saved.shows
          .map((s): Show | null => {
            const word = byId.get(s.wordId);
            return word ? { id: s.id, word, mode: s.mode, stage: s.stage, final: s.final } : null;
          })
          .filter((s): s is Show => s !== null);
        // due-слова, которых не было в сохранённой очереди, — в конец;
        // порция новых слов (п.51) считается вместе с уже восстановленными
        const restoredWordIds = new Set(restored.map((s) => s.word.id));
        const restoredFresh = new Set(
          restored.filter((s) => s.mode !== null).map((s) => s.word.id),
        );
        const leftovers = due.filter((w) => !restoredWordIds.has(w.id));
        // лимит считаем по всему словарю, включая слова уже в очереди:
        // иначе каждое восстановление сессии добирало новые сверх лимита
        const plan = planSessionWords(due.map(toPlanWord), { limit });
        const leftoverIds = new Set(leftovers.map((w) => w.id));
        const leftoverById = new Map(leftovers.map((w) => [w.id, w]));
        const pick = (list: { id: number }[]) =>
          list
            .filter((w) => leftoverIds.has(w.id))
            .map((w) => leftoverById.get(w.id))
            .filter((w): w is VocabWord => Boolean(w));
        const appended = buildGraduatedQueue(
          pick(plan.reviews),
          pick(plan.fresh),
          undefined,
          Math.max(0, NEW_WORDS_PER_SESSION - restoredFresh.size),
        );
        if (restored.length > 0) {
          const showIds = new Set(restored.map((s) => s.id));
          return {
            queue: scheduleModes([...restored, ...appended]),
            relearningIds: saved.relearningIds.filter((id) => showIds.has(id)),
          };
        }
      }
    }
  } catch {
    // битые данные — начинаем свежую сессию
  }
  return freshQueue(due, limit);
}

const VERDICT_TEXT: Record<TypedVerdict, { text: string; classes: string }> = {
  correct: { text: "Точно!", classes: "text-success" },
  typo: { text: "Почти верно — опечатка", classes: "text-accent" },
  "diacritic-warning": { text: "Засчитано, но следи за диакритикой", classes: "text-accent" },
  wrong: { text: "Неверно", classes: "text-danger" },
};

const RATING_BUTTONS: { rating: SrsRating; label: string; classes: string }[] = [
  { rating: "again", label: "Снова", classes: "border-danger text-danger" },
  { rating: "hard", label: "Трудно", classes: "border-accent text-accent" },
  { rating: "good", label: "Хорошо", classes: "border-success text-success" },
  { rating: "easy", label: "Легко", classes: "border-foreground/40 text-foreground/70" },
];

export default function VocabPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [flipped, setFlipped] = useState(false);
  /** карточка была перевёрнута хоть раз — оценки остаются видны */
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"auto" | "flip" | "typed">("auto");
  const [answeredCount, setAnsweredCount] = useState(0);
  /** строгий режим: карточка перезапускается, пока ответ не станет точным */
  const [strict, setStrict] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [strictBlocked, setStrictBlocked] = useState<StrictBlock>(false);
  /** показы, по которым результат уже ушёл в интервалы и ошибки */
  const gradedShows = useRef<Set<number>>(new Set());
  const firstRatings = useRef<Map<number, SrsRating>>(new Map());
  // следующая карточка показывается с начала: на телефоне иначе остаёшься
  // у кнопки и переход выглядит как «ничего не произошло»
  useEffect(() => {
    scrollToTask(null);
  }, [answeredCount]);
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStrict(loadStrictMode());
  }, []);

  useEffect(() => {
    // localStorage доступен только на клиенте
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(loadSettings());
  }, []);

  function updateSettings(patch: Partial<ClientSettings>) {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }
  const [typedInput, setTypedInput] = useState("");
  const [typedVerdict, setTypedVerdict] = useState<TypedVerdict | null>(null);

  // батч заполнения морфологии (шаг 39)
  type MorphFill =
    | { phase: "idle"; pending: { id: number; lemma: string }[] }
    | { phase: "running"; total: number; done: number; failed: string[] }
    | { phase: "finished"; total: number; failed: string[] };
  const [morph, setMorph] = useState<MorphFill>({ phase: "idle", pending: [] });

  const morphLoaded = useRef(false);
  useEffect(() => {
    if (morphLoaded.current) return;
    morphLoaded.current = true;
    void (async () => {
      const res = await fetch("/api/morph").catch(() => null);
      if (!res?.ok) return;
      const body = await res.json();
      setMorph({ phase: "idle", pending: body.pending ?? [] });
    })();
  }, []);

  async function fillForms() {
    if (morph.phase !== "idle" || morph.pending.length === 0) return;
    const pending = morph.pending;
    const failed: string[] = [];
    setMorph({ phase: "running", total: pending.length, done: 0, failed: [] });
    for (let i = 0; i < pending.length; i++) {
      const res = await fetch("/api/morph", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wordId: pending[i].id }),
      }).catch(() => null);
      if (!res?.ok) failed.push(pending[i].lemma);
      setMorph({ phase: "running", total: pending.length, done: i + 1, failed: [...failed] });
    }
    setMorph({ phase: "finished", total: pending.length, failed });
  }

  const direction: Direction =
    settings.cardDirection === "mixed"
      ? answeredCount % 2 === 0
        ? "lt_ru"
        : "ru_lt"
      : settings.cardDirection;

  // текущий показ: градуированный (п.50) диктует режим; обычный — планировщик
  // (шаг 51) в режиме «Авто» или ручной тумблер
  const show = state.phase === "ready" ? currentItem(state.session) : null;
  const word = show?.word ?? null;
  type RenderKind =
    | "intro"
    | "flip"
    | "choice"
    | "manual-typed"
    | "input-ru-lt"
    | "input-lt-ru"
    | "input-dictation"
    | "input-cloze";
  const renderKind: RenderKind = (() => {
    if (show?.mode === "choice") return "choice";
    if (show?.mode === "typed") return "input-ru-lt";
    if (show?.mode === "intro") return "intro";
    if (show?.mode === "dictation") return "input-dictation";
    if (mode === "flip") return "flip";
    if (mode === "typed") return "manual-typed";
    switch (show?.schedMode ?? "choice") {
      case "choice":
        return "choice";
      case "typed-ru-lt":
        return "input-ru-lt";
      case "typed-lt-ru":
        return "input-lt-ru";
      case "dictation":
        return "input-dictation";
      case "cloze":
        return "input-cloze";
    }
  })();

  // автоозвучка литовской стороны (лицевая сторона flip-карточки),
  // только если аудио уже в кэше — генерацию не ждём
  const currentShowId = show?.id ?? null;
  const currentAudioUrl = word?.audio_url ?? null;
  useEffect(() => {
    if (renderKind !== "flip" || !settings.autoPlay || !currentAudioUrl) return;
    const audio = new Audio(currentAudioUrl);
    audio.play().catch(() => {
      // браузер блокирует автоплей до первого взаимодействия — молчим
    });
  }, [currentShowId, currentAudioUrl, renderKind, settings.autoPlay]);

  const load = useCallback(async () => {
    const res = await fetch("/api/vocab").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить словарь." });
      return;
    }
    const body = await res.json();
    const now = Date.now();
    const all = body.words as (VocabWord & { due_at: string })[];
    const due = all.filter((w) => new Date(w.due_at).getTime() <= now);
    let topic = "all";
    try {
      const saved = localStorage.getItem(TOPIC_STORAGE_KEY);
      if (saved && (saved === "all" || all.some((w) => w.topic === saved))) topic = saved;
    } catch {
      // недоступный localStorage — учим все темы
    }
    const topics: string[] = [];
    for (const w of all) if (!topics.includes(w.topic)) topics.push(w.topic);
    setState({
      phase: "ready",
      // планировщику нужен весь словарь, а не только просроченные слова:
      // иначе отвеченное слово уходит в будущее, пропадает из вида — и
      // сессия каждый раз добирает новые сверх лимита слов в работе
      session: restoreSession(filterByTopic(all, topic), loadSettings().wordsInProgress),
      stats: body.stats,
      due,
      all,
      loadedAt: now,
      topics,
      topic,
      // пары «lietuvis / lietuvė» разворачиваются в отдельные словарные
      // единицы — иначе правило «диакритика меняет слово» их не видит
      dictionary: (body.words as { lemma: string }[]).flatMap((w) =>
        w.lemma.split("/").map((part) => part.trim()),
      ),
    });
  }, []);

  /** Смена темы: сессия пересобирается из отфильтрованных due-слов. */
  function pickTopic(topic: string) {
    if (state.phase !== "ready" || state.topic === topic) return;
    try {
      localStorage.setItem(TOPIC_STORAGE_KEY, topic);
    } catch {
      // некритично
    }
    persistSession(null); // сохранённая очередь другой темы больше не актуальна
    setState({
      ...state,
      topic,
      session: freshQueue(filterByTopic(state.all, topic), settings.wordsInProgress),
    });
    setAnsweredCount(0);
  }

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  // setBusy асинхронен — синхронный ref закрывает гонку двойного клика/Enter
  const busyRef = useRef(false);

  async function submitRating(rating: SrsRating, exact: boolean = rating === "good" || rating === "easy") {
    if (state.phase !== "ready" || busy || busyRef.current) return;
    const current = currentItem(state.session);
    if (!current) return;
    const w = current.word;
    busyRef.current = true;
    setBusy(true);
    setStrictBlocked(false);
    // счёт, интервалы и ошибки — только по первой попытке: в строгом
    // режиме карточку переписывают, и повтор ничего не меняет
    const firstAttempt = !gradedShows.current.has(current.id);
    if (firstAttempt) {
      gradedShows.current.add(current.id);
      firstRatings.current.set(current.id, rating);
    }
    // градуированный промежуточный показ (п.50) в FSRS не пишется —
    // слово уходит в долгую память только с последнего показа тройки
    if (current.final && firstAttempt) {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: w.id,
          rating,
          direction:
            renderKind === "input-ru-lt" || (renderKind === "manual-typed" && direction === "ru_lt")
              ? "ru_lt"
              : "lt_ru",
          // ползунок удержания раньше слушала только тренировка дня
          desiredRetention: settings.desiredRetention,
        }),
      }).catch(() => null);
      if (!res?.ok) {
        busyRef.current = false;
        setBusy(false);
        setState({ phase: "error", message: "Не удалось сохранить ответ. Обнови страницу." });
        return;
      }
    }
    if (rating === "again" && current.final && firstAttempt) {
      // промах — в очередь ошибок; не блокируем сессию
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: w.id,
          kind: "lexical",
          source:
            renderKind === "flip"
              ? "flashcard"
              : renderKind === "choice"
                ? "choice"
                : `typed-${direction}`,
          payload: {
            lemma: w.lemma,
            ru: w.ru,
            example: w.example,
            answered: renderKind === "manual-typed" ? typedInput : undefined,
          },
        }),
      }).catch(() => null);
    }
    if (!current.mode && current.schedMode && firstAttempt) {
      const history = loadModeHistory();
      history[w.id] = current.schedMode;
      saveModeHistory(history);
    }
    // строгий режим: неверный и «почти» (опечатка, диакритика) — карточка
    // перезапускается на месте, к следующей идём только с точным ответом
    if (strict && !exact) {
      setAttempt((n) => n + 1);
      setStrictBlocked(rating === "again" ? "wrong" : "close");
      busyRef.current = false;
      setBusy(false);
      return;
    }
    // «Снова» возвращает карточку в очередь этой же сессии (lib/session);
    // смена карточки мгновенная — появление анимируется CSS'ом по key
    const next = advanceSession(state.session, firstRatings.current.get(current.id) ?? rating);
    firstRatings.current.delete(current.id);
    gradedShows.current.delete(current.id);
    setAttempt(0);
    persistSession(isDone(next) ? null : next);
    if (isDone(next)) {
      started.current = false;
      setState({ phase: "loading" });
      void load();
    } else {
      setState({ ...state, session: next });
    }
    setFlipped(false);
    setRevealed(false);
    // замок двойного клика снимаем ВСЕГДА: иначе после первого же ответа
    // карточка перестаёт переключаться («жму дальше — слово не меняется»)
    busyRef.current = false;
    setBusy(false);
    setAnsweredCount((n) => n + 1);
    setTypedInput("");
    setTypedVerdict(null);
  }

  function checkTypedAnswer() {
    if (state.phase !== "ready" || typedVerdict !== null) return;
    if (!word || typedInput.trim().length === 0) return;
    const v =
      direction === "lt_ru"
        ? checkRuAnswer(typedInput, word.ru)
        : checkLtAnswer(typedInput, word.lemma, { dictionary: state.dictionary });
    setTypedVerdict(v);
    if (v !== "wrong") playCorrectSound();
  }

  /** Ближайший к вводу вариант эталона — для подсветки отличий. */
  function closestExpected(w: VocabWord): string {
    const source = direction === "lt_ru" ? w.ru.replace(/\([^)]*\)/gu, "") : w.lemma;
    const variants = source
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    return variants.reduce((best, v) =>
      damerauLevenshtein(typedInput.toLowerCase(), v.toLowerCase()) <
      damerauLevenshtein(typedInput.toLowerCase(), best.toLowerCase())
        ? v
        : best,
    );
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          {state.phase === "ready" && !isDone(state.session) && (
            <span className="flex items-center gap-3">
              <span className="text-sm text-foreground/70">
                на повторение: {remainingCount(state.session)}
              </span>
              <button
                type="button"
                onClick={() => updateSettings({ autoPlay: !settings.autoPlay })}
                aria-label={settings.autoPlay ? "Выключить звук" : "Включить звук"}
                title={settings.autoPlay ? "Автоозвучка включена" : "Автоозвучка выключена"}
                className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                  settings.autoPlay
                    ? "bg-accent/15 hover:bg-accent/25"
                    : "bg-foreground/5 hover:bg-foreground/10 opacity-60"
                }`}
              >
                <span aria-hidden>{settings.autoPlay ? "🔊" : "🔇"}</span>
              </button>
            </span>
          )}
        </div>

        {/* учить по теме или все вместе (шаг: темы карточек) */}
        {state.phase === "ready" && state.topics.length > 1 && (
          <TopicPicker
            topics={state.topics.map((t) => ({
              name: t,
              count: state.due.filter((w) => w.topic === t).length,
            }))}
            selected={state.topic === "all" ? new Set() : new Set([state.topic])}
            multi={false}
            onChange={(next) => pickTopic(next.size === 0 ? "all" : [...next][0])}
          />
        )}

        {morph.phase === "idle" && morph.pending.length > 0 && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-surface p-4 shadow-sm">
            <p className="text-sm text-foreground/70">
              У {morph.pending.length} слов не заполнены формы склонения и спряжения.
            </p>
            <button
              type="button"
              onClick={() => void fillForms()}
              className="shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-medium whitespace-nowrap text-accent-ink"
            >
              Заполнить формы
            </button>
          </div>
        )}
        {morph.phase === "running" && (
          <div className="mt-4 rounded-xl bg-surface p-4 shadow-sm">
            <p className="text-sm text-foreground/70">
              Заполняю формы: {morph.done} из {morph.total}
              {morph.failed.length > 0 && ` · не вышло: ${morph.failed.length}`}… Можно
              заниматься — это идёт в фоне.
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${(morph.done / morph.total) * 100}%` }}
              />
            </div>
          </div>
        )}
        {morph.phase === "finished" && (
          <div className="mt-4 rounded-xl bg-surface p-4 shadow-sm">
            <p className="text-sm text-foreground/70">
              Формы заполнены: {morph.total - morph.failed.length} из {morph.total}.
              {morph.failed.length > 0 &&
                ` Не подтвердились: ${morph.failed.join(", ")} — попробуй позже.`}
            </p>
          </div>
        )}

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Загружаю словарь…" />
          </div>
        )}

        {state.phase === "error" && (
          <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{state.message}</p>
            <button
              type="button"
              onClick={() => {
                setState({ phase: "loading" });
                started.current = false;
                void load();
              }}
              className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
            >
              Попробовать ещё раз
            </button>
          </div>
        )}

        {state.phase === "ready" && isDone(state.session) && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            <Confetti />
            <div className="flex justify-center">
              <Mascot mood="happy" size={110} />
            </div>
            <p className="mt-2 font-heading text-3xl font-semibold text-success">
              Всё повторено!
            </p>
            <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
              <div>
                <dt className="text-sm text-foreground/70">всего</dt>
                <dd className="font-heading text-2xl font-semibold">
                  {state.stats.total}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/70">выучено</dt>
                <dd className="font-heading text-2xl font-semibold text-success">
                  {state.stats.learned}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/70">в работе</dt>
                <dd className="font-heading text-2xl font-semibold text-accent">
                  {state.stats.inProgress}
                </dd>
              </div>
            </dl>
          </div>
        )}

        {show && !show.mode && (
          <div className="mt-4 flex justify-center gap-1 rounded-full bg-foreground/5 p-1 text-sm">
            {(
              [
                ["auto", "Авто"],
                ["flip", "Переворот"],
                ["typed", "Ввод"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                className={`flex-1 rounded-full px-4 py-2.5 transition-colors ${
                  mode === value ? "bg-surface font-medium shadow-sm" : "text-foreground/70"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {state.phase === "ready" && !isDone(state.session) && (
          <SessionBanners result={null} strictBlocked={strictBlocked} />
        )}

        {show?.mode && renderKind !== "intro" && (
          <p className="mt-4 text-center text-xs font-medium tracking-wide text-accent uppercase">
            Новое слово · показ {(show.stage ?? 0) + 1} из {GRADUATION_MODES.length}
          </p>
        )}

        {renderKind === "intro" && word && (
          <div
            key={`intro-${show!.id}:${attempt}`}
            className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm"
          >
            <WordIntro
              header={`Новое слово · показ ${(show!.stage ?? 0) + 1} из ${GRADUATION_MODES.length} · собери слово`}
              lemma={word.lemma}
              ru={word.ru}
              example={usefulExample(word.example)}
              audioUrl={word.audio_url}
              autoPlay={settings.autoPlay}
              onNext={(ok) => void submitRating(ok ? "good" : "again", ok)}
            />
          </div>
        )}

        {renderKind === "choice" && word && (
          <div
            key={`choice-${show!.id}-${answeredCount}:${attempt}`}
            className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm"
          >
            {(() => {
              const choice = buildTranslationChoice(
                word.ru,
                state.phase === "ready" ? state.due.map((w) => w.ru) : [],
                show!.id * 31 + answeredCount,
              );
              // в словаре одно слово — выбирать не из чего, просим ввод
              if (!choice) {
                return (
                  <InputTask
                    header="Переведи на русский"
                    prompt={<p className="font-heading text-3xl font-semibold">{word.lemma}</p>}
                    audioUrl={word.audio_url}
                    autoPlay={settings.autoPlay}
                    placeholder="перевод…"
                    check={(input) => checkRuAnswer(input, word.ru)}
                    correctDisplay={word.ru}
                    onNext={(v) => void submitRating(verdictToRating(v), v === "correct")}
                  />
                );
              }
              return (
                <ChoiceExercise
                  exercise={{
                    question: `Что значит «${word.lemma}»?`,
                    options: choice.options,
                    correct: choice.correct,
                  }}
                  audioUrl={word.audio_url}
                  autoPlay={settings.autoPlay}
                  onNext={(ok) => void submitRating(ok ? "good" : "again", ok)}
                />
              );
            })()}
          </div>
        )}

        {(renderKind === "input-ru-lt") && word && (
          <div key={`grad-typed-${show!.id}-${answeredCount}:${attempt}`} className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm">
            <InputTask
              header="Впиши по-литовски"
              prompt={<p className="font-heading text-3xl font-semibold">{word.ru}</p>}
              placeholder="žodis…"
              check={(input) => checkLtAnswer(input, word.lemma, { dictionary: state.phase === "ready" ? state.dictionary : [] })}
              correctDisplay={word.lemma}
              onNext={(v) => void submitRating(verdictToRating(v), v === "correct")}
            />
          </div>
        )}

        {renderKind === "input-dictation" && word && (
          <div key={`grad-dict-${show!.id}-${answeredCount}:${attempt}`} className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm">
            <InputTask
              header="Диктант · напиши, что слышишь"
              prompt={<p className="text-4xl">🎧</p>}
              audioUrl={word.audio_url}
              audioWordId={word.id}
              placeholder="ką girdi…"
              check={(input) => checkLtAnswer(input, word.lemma, { dictionary: state.phase === "ready" ? state.dictionary : [] })}
              correctDisplay={`${word.lemma} — ${word.ru}`}
              onNext={(v) => void submitRating(verdictToRating(v), v === "correct")}
            />
          </div>
        )}

        {renderKind === "input-lt-ru" && word && (
          <div key={`sched-ltru-${show!.id}-${answeredCount}:${attempt}`} className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm">
            <InputTask
              header="Переведи на русский"
              prompt={<p className="font-heading text-3xl font-semibold">{word.lemma}</p>}
              audioUrl={word.audio_url}
              autoPlay={settings.autoPlay}
              placeholder="перевод…"
              check={(input) => checkRuAnswer(input, word.ru)}
              correctDisplay={word.ru}
              onNext={(v) => void submitRating(verdictToRating(v), v === "correct")}
            />
          </div>
        )}

        {renderKind === "input-cloze" && word && (
          <div key={`sched-cloze-${show!.id}-${answeredCount}:${attempt}`} className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm">
            {(() => {
              const cloze = clozeOf(word);
              if (!cloze) return null;
              return (
                <InputTask
                  header="Заполни пропуск в примере"
                  prompt={
                    <div>
                      <p className="font-heading text-2xl font-semibold">{cloze.sentence}</p>
                      <p className="mt-1 text-sm text-foreground/70">{cloze.ru}</p>
                    </div>
                  }
                  placeholder="слово…"
                  check={(input) =>
                    checkLtAnswer(input, cloze.answer, {
                      dictionary: state.phase === "ready" ? state.dictionary : [],
                    })
                  }
                  correctDisplay={cloze.answer}
                  onNext={(v) => void submitRating(verdictToRating(v), v === "correct")}
                />
              );
            })()}
          </div>
        )}

        {word && renderKind === "manual-typed" && (
          <div
            key={`typed-${show!.id}-${answeredCount}:${attempt}`}
            className="card-enter mt-4"
          >
            <div className="rounded-2xl bg-surface p-8 text-center shadow-sm">
              <p className="text-sm text-foreground/70">
                {direction === "lt_ru" ? "напиши перевод по-русски" : "напиши по-литовски"}
              </p>
              <p className="mt-3 font-heading text-3xl font-semibold">
                {direction === "lt_ru"
                  ? word!.lemma
                  : word!.ru}
              </p>
              {settings.productionEffect && typedVerdict === null && (
                <p className="mt-2 text-xs text-foreground/70">
                  🗣 Произнеси вслух, потом печатай
                </p>
              )}
              <input
                type="text"
                value={typedInput}
                disabled={typedVerdict !== null}
                onChange={(e) => setTypedInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") checkTypedAnswer();
                }}
                placeholder={direction === "lt_ru" ? "перевод…" : "žodis…"}
                className="mt-5 w-full rounded-lg border border-foreground/15 bg-background px-4 py-3 text-center outline-none focus:border-accent"
              />
              {typedVerdict === null ? (
                <button
                  type="button"
                  disabled={typedInput.trim().length === 0}
                  onClick={checkTypedAnswer}
                  className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
                >
                  Проверить
                </button>
              ) : (
                <div className="mt-4 text-left">
                  <p className={`text-center font-medium ${VERDICT_TEXT[typedVerdict].classes}`}>
                    {VERDICT_TEXT[typedVerdict].text}
                  </p>
                  {typedVerdict !== "correct" && (
                    <p className="mt-2 text-center font-mono text-lg">
                      {diffLetters(typedInput, closestExpected(word!)).map(
                        (op, i) => {
                          if (op.type === "same")
                            return <span key={i}>{op.char}</span>;
                          if (op.type === "sub")
                            return (
                              <span key={i} className="rounded bg-danger/15 px-0.5 text-danger">
                                {op.expected}
                              </span>
                            );
                          if (op.type === "missing")
                            return (
                              <span key={i} className="rounded bg-accent/20 px-0.5 text-accent">
                                {op.expected}
                              </span>
                            );
                          return (
                            <span key={i} className="rounded bg-danger/15 px-0.5 text-danger/60 line-through">
                              {op.answer}
                            </span>
                          );
                        },
                      )}
                    </p>
                  )}
                  <p className="mt-2 text-center text-sm text-foreground/70">
                    Правильно:{" "}
                    <span className="font-medium text-foreground">
                      {direction === "lt_ru"
                        ? word!.ru
                        : word!.lemma}
                    </span>
                  </p>
                  <div className="mt-4 grid grid-cols-4 gap-2">
                    {RATING_BUTTONS.map(({ rating, label, classes }) => (
                      <button
                        key={rating}
                        type="button"
                        disabled={busy}
                        onClick={() => void submitRating(rating)}
                        className={`rounded-xl border bg-surface px-2 py-3 text-sm font-medium disabled:opacity-40 ${classes} ${
                          verdictToRating(typedVerdict) === rating
                            ? "ring-2 ring-accent ring-offset-1"
                            : ""
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {word && renderKind === "flip" && (
          <div
            key={`flip-${show!.id}-${answeredCount}:${attempt}`}
            className="card-enter relative mt-4"
          >
            <AudioButton
              wordId={word!.id}
              className="absolute top-3 right-3 z-10"
            />
            <div className="flip-scene">
              <div
                className={`flip-inner ${flipped ? "is-flipped" : ""}`}
                onClick={() => {
                  setFlipped((f) => !f);
                  setRevealed(true);
                }}
              >
                <div className="flip-face flex min-h-56 w-full cursor-pointer flex-col items-center justify-center rounded-2xl bg-surface p-8 text-center shadow-sm">
                  <span className="font-heading text-4xl font-semibold">
                    {word!.lemma}
                  </span>
                  <span className="mt-4 text-sm text-foreground/40">
                    тапни, чтобы перевернуть
                  </span>
                </div>
                <div className="flip-face flip-back flex min-h-56 w-full cursor-pointer flex-col items-center justify-center rounded-2xl bg-surface p-8 text-center shadow-sm">
                  <span className="text-sm text-foreground/40">
                    {word!.lemma}
                  </span>
                  <span className="mt-2 font-heading text-3xl font-semibold">
                    {word!.ru}
                  </span>
                  {word!.example && (
                    <span className="mt-3 text-sm text-foreground/70 italic">
                      {word!.example}
                    </span>
                  )}
                  {word!.has_table && (
                    <Link
                      href={`/table/${word!.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-3 text-sm font-medium text-accent hover:underline"
                    >
                      Таблица склонения →
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {revealed && (
              <div className="mt-4 grid grid-cols-4 gap-2">
                {RATING_BUTTONS.map(({ rating, label, classes }) => (
                  <button
                    key={rating}
                    type="button"
                    disabled={busy}
                    onClick={() => void submitRating(rating)}
                    className={`rounded-xl border bg-surface px-2 py-3 text-sm font-medium disabled:opacity-40 ${classes}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* весь словарь — всегда виден: пустая очередь не значит, что слова пропали */}
        {state.phase === "ready" && state.all.length > 0 && (
          <section className="mt-8 rounded-2xl bg-surface p-5 shadow-sm">
            <h2 className="font-heading text-lg font-semibold">
              Твои слова · {state.all.length}
            </h2>
            <p className="mt-1 text-xs text-foreground/60">
              Сюда попадают слова пройденных глав и импортированных колод. «Выучено» —
              {" "}
              {LEARNED_STREAK} верных ответов подряд при точности от 80% (или{" "}
              {LEARNED_STREAK_STRONG} подряд, если раньше были ошибки): считается сама
              учёба, а не дни в календаре, так что дойти можно за один заход.
            </p>
            <ul className="mt-3 divide-y divide-foreground/10">
              {[...state.all]
                .sort((a, b) => a.lemma.localeCompare(b.lemma, "lt"))
                .map((w) => {
                  const dueMs = new Date(w.due_at).getTime();
                  const dueLabel =
                    dueMs <= state.loadedAt
                      ? "повтор: сейчас"
                      : `повтор: ${new Date(w.due_at).toLocaleDateString("ru-RU", {
                          day: "numeric",
                          month: "short",
                        })}`;
                  const badge = isLearned(w)
                    ? { text: "выучено", cls: "bg-success/25 font-semibold text-success" }
                    : w.state === "new"
                      ? { text: "новое", cls: "bg-foreground/10 text-foreground/70" }
                      : w.state === "review"
                        ? { text: "повторяется", cls: "bg-success/15 text-success" }
                        : { text: "учится", cls: "bg-accent/15 text-accent-deep" };
                  return (
                    <li key={w.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate">
                          <span className="font-medium">{w.lemma}</span>
                          <span className="text-foreground/70"> — {w.ru}</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 text-xs">
                        {w.answers_total > 0 && !isLearned(w) && (
                          <span className="text-foreground/50">
                            ещё {streakToLearn(w)} верных подряд ·{" "}
                            {Math.round(accuracyOf(w) * 100)}%
                          </span>
                        )}
                        <span className="text-foreground/50">{dueLabel}</span>
                        <span className={`rounded-full px-2 py-0.5 font-medium ${badge.cls}`}>
                          {badge.text}
                        </span>
                      </div>
                    </li>
                  );
                })}
            </ul>
          </section>
        )}

        {state.phase === "ready" && (
          <>
            <SessionSettings
              settings={settings}
              onChange={updateSettings}
              strict={{
                value: strict,
                onChange: (on) => {
                  setStrict(on);
                  saveStrictMode(on);
                },
              }}
              showRetention
              showWordsInProgress
            />
            <div className="mt-3 flex justify-center gap-6 text-xs text-foreground/70">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={settings.productionEffect}
                  onChange={(e) => updateSettings({ productionEffect: e.target.checked })}
                />
                напоминать произносить вслух
              </label>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
