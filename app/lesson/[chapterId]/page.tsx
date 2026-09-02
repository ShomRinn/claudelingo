"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Spinner from "@/components/Spinner";
import ChoiceExercise from "@/components/ChoiceExercise";
import AssembleExercise from "@/components/AssembleExercise";
import InputTask from "@/components/InputTask";
import WhyButton from "@/components/WhyButton";
import InlineCheck from "@/components/InlineCheck";
import Mascot from "@/components/Mascot";
import Confetti from "@/components/Confetti";
import AudioButton from "@/components/AudioButton";
import type { CheckItem, LessonContent, TheorySection } from "@/lib/lesson";

/** Таблицы markdown — в контейнер: рамка со скруглением и скролл на мобиле. */
const markdownComponents = {
  table: (props: React.ComponentProps<"table">) => (
    <div className="table-wrap">
      <table {...props} />
    </div>
  ),
};

/** Проверки раздела: новый массив checks или одиночный check первой волны. */
function sectionChecks(section: TheorySection): CheckItem[] {
  if (section.checks?.length) return section.checks;
  if (section.check) {
    return [{ type: "choice", explain: section.check.explain ?? "", ...section.check }];
  }
  return [];
}
import type { LessonContentStored } from "@/lib/wordCloze";
import type { PracticeItem } from "@/lib/lessonPractice";
import {
  parseSavedPractice,
  practiceKey,
  serializePractice,
} from "@/lib/practiceSession";
import { loadStrictMode, saveStrictMode } from "@/lib/strictMode";
import { loadSettings, saveSettings } from "@/lib/clientSettings";
import { preloadSuccessSound } from "@/lib/sound";
import {
  SessionArrows,
  SessionBanners,
  StrictToggle,
  type StrictBlock,
} from "@/components/SessionNav";
import { checkLtAnswer, checkRuAnswer } from "@/lib/typedReview";
import { checkTyped } from "@/lib/answer";
import { checkEnding } from "@/lib/morph/ending";
import { checkTransformAnswer } from "@/lib/morph/transform";
import { checkClozeAnswer } from "@/lib/morph/cloze";

type LessonResponse = {
  lesson: LessonContent;
  validated: boolean;
  cached: boolean;
  chapter: { id: number; title: string; status: "new" | "generated" | "done" };
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; data: LessonResponse };

export default function LessonPage(props: PageProps<"/lesson/[chapterId]">) {
  const { chapterId } = use(props.params);
  const [state, setState] = useState<State>({ phase: "loading" });
  const [wordIds, setWordIds] = useState<Record<string, number>>({});
  const router = useRouter();
  const [mode, setMode] = useState<"lesson" | "exercises" | "finished">("lesson");
  /** передовая: первый ещё не отвеченный индекс */
  const [exerciseIndex, setExerciseIndex] = useState(0);
  /** просматриваемый индекс (≤ передовой): назад = повтор без записи */
  const [viewIndex, setViewIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<("c" | "w" | null)[]>([]);
  const [strict, setStrict] = useState(false);
  const [strictBlocked, setStrictBlocked] = useState<StrictBlock>(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [successSound, setSuccessSound] = useState(true);

  useEffect(() => {
    // localStorage — только на клиенте
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStrict(loadStrictMode());
    setSuccessSound(loadSettings().successSound);
    preloadSuccessSound();
  }, []);
  const [marking, setMarking] = useState(false);
  const [markError, setMarkError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const [clozeBusy, setClozeBusy] = useState(false);

  /** Дозаработать cloze-предложения (шаг 48): кэш в content.cloze. */
  async function generateCloze() {
    if (state.phase !== "ready" || clozeBusy) return;
    setClozeBusy(true);
    const res = await fetch("/api/lesson/cloze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chapterId: Number(chapterId) }),
    }).catch(() => null);
    if (res?.ok) {
      const body = await res.json();
      setState({
        phase: "ready",
        data: {
          ...state.data,
          lesson: { ...state.data.lesson, cloze: body.cloze } as LessonContent,
        },
      });
    }
    setClozeBusy(false);
  }

  // динамическая практика (~25 заданий большинства типов)
  const [practice, setPractice] = useState<{
    items: PracticeItem[];
    dictionary: string[];
  } | null>(null);
  const [practiceLoading, setPracticeLoading] = useState(false);
  const [practiceError, setPracticeError] = useState(false);

  const load = useCallback(async () => {
    setState({ phase: "loading" });
    let res: Response;
    try {
      res = await fetch("/api/lesson", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapterId: Number(chapterId) }),
      });
    } catch {
      setState({ phase: "error", message: "Обрыв сети. Проверь соединение." });
      return;
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setState({
        phase: "error",
        message: body?.error ?? `Сервер ответил ${res.status}`,
      });
      return;
    }
    setState({ phase: "ready", data: await res.json() });
    // восстановление незаконченной практики (случайно закрытая вкладка)
    try {
      const saved = parseSavedPractice(localStorage.getItem(practiceKey(chapterId)), Date.now());
      if (saved) {
        setPractice({ items: saved.items, dictionary: saved.dictionary });
        setExerciseIndex(saved.index);
        setViewIndex(saved.index);
        setCorrectCount(saved.correct);
        setResults(saved.results ?? []);
      }
    } catch {
      // битые данные — начнём практику заново
    }
    // id слов из словаря — для кнопок озвучки в списке слов (единый кэш)
    const vocabRes = await fetch("/api/vocab").catch(() => null);
    if (vocabRes?.ok) {
      const body = await vocabRes.json();
      setWordIds(
        Object.fromEntries(
          (body.words as { id: number; lemma: string }[]).map((w) => [
            w.lemma.trim().toLowerCase(),
            w.id,
          ]),
        ),
      );
    }
  }, [chapterId]);

  // guard от двойного вызова эффекта (StrictMode): повторный POST запустил бы
  // вторую генерацию урока параллельно. Ключ — chapterId: при переходе
  // между уроками без размонтирования загрузка обязана перезапуститься.
  const startedFor = useRef<string | null>(null);
  useEffect(() => {
    if (startedFor.current === chapterId) return;
    startedFor.current = chapterId;
    void load();
  }, [load, chapterId]);

  /** Сохранить позицию в localStorage — случайное закрытие вкладки не теряет прогресс. */
  const persistPractice = useCallback(
    (
      p: { items: PracticeItem[]; dictionary: string[] },
      index: number,
      correct: number,
      savedResults?: ("c" | "w" | null)[],
    ) => {
      try {
        localStorage.setItem(
          practiceKey(chapterId),
          serializePractice({ ...p, index, correct, results: savedResults }, Date.now()),
        );
      } catch {
        // localStorage недоступен — сессия просто не переживёт закрытие
      }
    },
    [chapterId],
  );

  const clearPractice = useCallback(() => {
    try {
      localStorage.removeItem(practiceKey(chapterId));
    } catch {
      // некритично
    }
  }, [chapterId]);

  async function startPractice() {
    setPracticeLoading(true);
    setPracticeError(false);
    const res = await fetch(`/api/lesson/practice?chapterId=${chapterId}`).catch(() => null);
    setPracticeLoading(false);
    if (!res?.ok) {
      setPracticeError(true);
      return;
    }
    const body = await res.json();
    const fresh = { items: body.items ?? [], dictionary: body.dictionary ?? [] };
    setPractice(fresh);
    setExerciseIndex(0);
    setViewIndex(0);
    setAttempt(0);
    setResults([]);
    setStrictBlocked(false);
    setCorrectCount(0);
    setMode("exercises");
    persistPractice(fresh, 0, 0, []);
  }

  /** Продолжить восстановленную сессию с того же места. */
  function resumePractice() {
    setMode("exercises");
  }

  const items = practice?.items ?? [];

  /** Промах — в очередь ошибок с типом и источником по виду задания. */
  function logMistake(item: PracticeItem) {
    let body: Record<string, unknown> | null = null;
    if (item.kind === "choice" || item.kind === "assemble") {
      body = {
        kind: "other",
        source: item.kind === "choice" ? "lesson-choice" : "lesson-assemble",
        payload: item.exercise,
      };
    } else if (item.kind === "word-cloze") {
      body = {
        wordId: item.wordId,
        kind: "lexical",
        source: "lesson-word-cloze",
        payload: {
          lemma: item.item.lemma,
          ru: item.item.ru,
          question: item.item.sentence,
          correct: item.item.answer,
        },
      };
    } else if (item.kind === "typed" || item.kind === "dictation") {
      body = {
        wordId: item.word.wordId,
        kind: "lexical",
        source: item.kind === "typed" ? "lesson-typed" : "lesson-dictation",
        payload: { lemma: item.word.lemma, ru: item.word.ru },
      };
    } else if (item.kind === "form-choice" || item.kind === "ending") {
      const e = item.exercise;
      body = {
        wordId: e.wordId,
        kind: "morph",
        source: item.kind === "form-choice" ? "lesson-forms" : "lesson-endings",
        payload: {
          lemma: e.lemma,
          ru: e.ru,
          targetKey: e.targetKey,
          question: e.question,
          correct: "options" in e ? e.options[e.correct] : e.stem + e.ending,
        },
      };
    } else {
      const t = item.task;
      body = {
        wordId: t.wordId,
        kind: "morph",
        source: item.kind === "transform" ? "lesson-transform" : "lesson-cloze",
        payload: {
          lemma: t.lemma,
          ru: t.ru,
          targetKey: "toKey" in t ? t.toKey : t.targetKey,
          correct: t.expected,
        },
      };
    }
    void fetch("/api/mistake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
  }

  function finishExercise(wasCorrect: boolean, exact: boolean = wasCorrect) {
    setStrictBlocked(false);
    const firstAttempt = viewIndex >= results.length || results[viewIndex] == null;
    let nextCorrect = correctCount;
    let nextResults = results;
    if (firstAttempt) {
      // счёт, ошибки и сохранение — только по первой попытке
      nextCorrect = correctCount + (wasCorrect ? 1 : 0);
      if (wasCorrect) setCorrectCount(nextCorrect);
      else logMistake(items[viewIndex]);
      nextResults = [...results];
      nextResults[viewIndex] = wasCorrect ? "c" : "w";
      setResults(nextResults);
    }
    if (strict && !exact) {
      // строгий режим: неверный и «почти» (опечатка) — остаёмся на задании,
      // карточка перезапускается; счёт уже зафиксирован первой попыткой
      setAttempt((n) => n + 1);
      setStrictBlocked(wasCorrect ? "close" : "wrong");
      if (firstAttempt && practice) {
        persistPractice(practice, exerciseIndex, nextCorrect, nextResults);
      }
      return;
    }
    if (viewIndex < exerciseIndex) {
      // это был повтор старого задания — просто шаг вперёд по истории
      setViewIndex((i) => i + 1);
      setAttempt(0);
      return;
    }
    if (exerciseIndex + 1 >= items.length) {
      setMode("finished");
      clearPractice(); // сессия закончена — восстанавливать нечего
    } else {
      setExerciseIndex((i) => i + 1);
      setViewIndex(exerciseIndex + 1);
      setAttempt(0);
      if (practice) persistPractice(practice, exerciseIndex + 1, nextCorrect, nextResults);
    }
  }

  function navBack() {
    if (viewIndex === 0) return;
    setViewIndex((i) => i - 1);
    setAttempt(0);
    setStrictBlocked(false);
  }

  function navForward() {
    if (viewIndex >= exerciseIndex) return;
    setViewIndex((i) => i + 1);
    setAttempt(0);
    setStrictBlocked(false);
  }

  /** Задание с вводом: вердикт кроме wrong считается зачтённым. */
  function renderItem(item: PracticeItem) {
    const dictionary = practice?.dictionary ?? [];
    switch (item.kind) {
      case "choice":
        return <ChoiceExercise exercise={item.exercise} onNext={finishExercise} />;
      case "assemble":
        return (
          <AssembleExercise
            exercise={{ ...item.exercise, alternatives: item.exercise.alternatives ?? [] }}
            onNext={finishExercise}
          />
        );
      case "typed":
        return item.direction === "ru_lt" ? (
          <InputTask
            header="Переведи на литовский"
            prompt={<p className="font-heading text-3xl font-semibold">{item.word.ru}</p>}
            placeholder="žodis…"
            check={(input) => checkLtAnswer(input, item.word.lemma, { dictionary })}
            correctDisplay={item.word.lemma}
            onNext={(v) => finishExercise(v !== "wrong", v === "correct")}
          />
        ) : (
          <InputTask
            header="Переведи на русский"
            prompt={<p className="font-heading text-3xl font-semibold">{item.word.lemma}</p>}
            audioUrl={item.word.audioUrl}
            placeholder="перевод…"
            check={(input) => checkRuAnswer(input, item.word.ru)}
            correctDisplay={item.word.ru}
            onNext={(v) => finishExercise(v !== "wrong", v === "correct")}
          />
        );
      case "dictation":
        return (
          <InputTask
            header="Напиши, что слышишь"
            prompt={<p className="text-4xl">🎧</p>}
            audioUrl={item.word.audioUrl}
            placeholder="ką girdi…"
            check={(input) => checkLtAnswer(input, item.word.lemma, { dictionary })}
            correctDisplay={`${item.word.lemma} — ${item.word.ru}`}
            onNext={(v) => finishExercise(v !== "wrong", v === "correct")}
          />
        );
      case "word-cloze":
        return (
          <InputTask
            header="Заполни пропуск"
            prompt={
              <div>
                <p className="font-heading text-2xl font-semibold">{item.item.sentence}</p>
                <p className="mt-1 text-sm text-foreground/70">{item.item.ru}</p>
              </div>
            }
            placeholder="слово…"
            check={(input) => checkTyped(input, item.item.answer, { dictionary })}
            correctDisplay={item.item.answer}
            onNext={(v) => finishExercise(v !== "wrong", v === "correct")}
          />
        );
      case "form-choice":
        return (
          <div>
            <p className="mb-3 text-center text-sm text-foreground/70">Выбери форму</p>
            <ChoiceExercise
              exercise={item.exercise}
              onNext={finishExercise}
              explain={
                <WhyButton
                  lemma={item.exercise.lemma}
                  form={item.exercise.options[item.exercise.correct]}
                  hint={item.exercise.question}
                />
              }
            />
          </div>
        );
      case "ending":
        return (
          <InputTask
            header="Заполни окончание"
            prompt={<p className="font-heading text-lg">{item.exercise.question}</p>}
            inputPrefix={item.exercise.stem}
            check={(input) =>
              checkEnding(input, item.exercise.ending, item.exercise.paradigmEndings)
            }
            correctDisplay={item.exercise.stem + item.exercise.ending}
            why={{
              lemma: item.exercise.lemma,
              form: item.exercise.stem + item.exercise.ending,
              hint: item.exercise.question,
            }}
            onNext={(v) => finishExercise(v !== "wrong", v === "correct")}
          />
        );
      case "transform":
        return (
          <InputTask
            header="Преобразуй форму"
            prompt={
              <div>
                <p className="font-heading text-3xl font-semibold">{item.task.given}</p>
                <p className="mt-1 text-xs text-foreground/70">{item.task.fromLabel}</p>
                <p className="mt-3 text-sm">
                  → <span className="font-medium text-accent">{item.task.toLabel}</span>
                </p>
              </div>
            }
            placeholder="нужная форма…"
            check={(input) => checkTransformAnswer(input, item.task)}
            correctDisplay={item.task.expected}
            why={{ lemma: item.task.lemma, form: item.task.expected, hint: item.task.toLabel }}
            onNext={(v) => finishExercise(v !== "wrong", v === "correct")}
          />
        );
      case "cloze":
        return (
          <InputTask
            header={`Управление · ${item.task.template.governor}`}
            prompt={
              <div>
                <p className="font-heading text-2xl font-semibold">{item.task.template.lt}</p>
                <p className="mt-1 text-sm text-foreground/70">{item.task.template.ru}</p>
                <p className="mt-3 text-lg">
                  <span className="font-medium">{item.task.lemma}</span>
                  <span className="text-foreground/70"> ({item.task.ru})</span>
                  {item.task.plural && <span className="ml-2 text-sm text-accent">мн. ч.</span>}
                </p>
              </div>
            }
            placeholder="форма…"
            check={(input) => checkClozeAnswer(input, item.task)}
            correctDisplay={item.task.expected}
            why={{
              lemma: item.task.lemma,
              form: item.task.expected,
              hint: item.task.template.governor,
            }}
            onNext={(v) => finishExercise(v !== "wrong", v === "correct")}
          />
        );
    }
  }

  async function refreshExercises() {
    if (state.phase !== "ready") return;
    setRefreshing(true);
    setRefreshError(false);
    const res = await fetch("/api/lesson/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chapterId: Number(chapterId) }),
    }).catch(() => null);
    if (res?.ok) {
      const body = await res.json();
      setState({
        phase: "ready",
        data: { ...state.data, lesson: body.lesson, validated: body.validated },
      });
      await startPractice(); // свежие choice/assemble попадут в новую сессию
    } else {
      setRefreshError(true);
    }
    setRefreshing(false);
  }

  async function markDone() {
    setMarking(true);
    setMarkError(false);
    const res = await fetch("/api/chapter/done", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chapterId: Number(chapterId) }),
    }).catch(() => null);
    if (res?.status === 204) {
      router.push("/program");
      return;
    }
    setMarking(false);
    setMarkError(true);
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        {mode === "exercises" ? (
          <button
            type="button"
            // прогресс не сбрасывается: сессия ждёт в localStorage,
            // кнопка на странице урока предложит продолжить
            onClick={() => setMode("lesson")}
            className="text-sm text-foreground/70 hover:text-foreground"
          >
            ← К уроку
          </button>
        ) : (
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
        )}

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Открываю урок… Если он ещё не готов, генерация займёт пару минут." />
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

        {state.phase === "ready" && mode === "finished" && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            <Confetti />
            <div className="flex justify-center">
              <Mascot mood="cheer" size={130} />
            </div>
            <p className="mt-2 font-heading text-4xl font-semibold text-accent">Šaunu!</p>
            <p className="mt-3 text-foreground/70">
              Верно {correctCount} из {items.length}
            </p>
            <button
              type="button"
              disabled={marking}
              onClick={() => void markDone()}
              className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
            >
              {marking ? "Отмечаю…" : "Отметить пройденной"}
            </button>
            {markError && (
              <p className="mt-3 text-sm text-danger">
                Не получилось сохранить. Попробуй ещё раз.
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setMode("lesson");
                setPractice(null);
                setExerciseIndex(0);
                setViewIndex(0);
                setAttempt(0);
                setResults([]);
                setCorrectCount(0);
              }}
              className="mt-4 text-sm text-foreground/70"
            >
              Вернуться к уроку
            </button>
          </div>
        )}

        {state.phase === "ready" && mode === "exercises" && items.length > 0 && (
          <div className="mt-6">
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-foreground/10">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${(exerciseIndex / items.length) * 100}%` }}
                />
              </div>
              <span className="text-sm text-foreground/70">
                {viewIndex + 1} / {items.length}
              </span>
            </div>
            <SessionBanners
              result={viewIndex < exerciseIndex ? (results[viewIndex] ?? null) : null}
              strictBlocked={strictBlocked}
            />
            <div
              key={`${viewIndex}:${attempt}`}
              className="card-enter mt-4 rounded-2xl bg-surface p-6 shadow-sm"
            >
              {renderItem(items[viewIndex])}
            </div>
            <div className="mt-3">
              <SessionArrows
                viewIndex={viewIndex}
                frontier={exerciseIndex}
                onBack={navBack}
                onForward={navForward}
              />
            </div>
            <div className="mt-6 space-y-3 rounded-2xl bg-surface p-4 text-sm shadow-sm">
              <StrictToggle
                strict={strict}
                onChange={(on) => {
                  setStrict(on);
                  saveStrictMode(on);
                }}
              />
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <span className="text-foreground/70">Звук при верном ответе</span>
                <input
                  type="checkbox"
                  checked={successSound}
                  onChange={(e) => {
                    setSuccessSound(e.target.checked);
                    saveSettings({ ...loadSettings(), successSound: e.target.checked });
                  }}
                  className="h-4 w-4 accent-[var(--color-accent)]"
                />
              </label>
            </div>
          </div>
        )}

        {state.phase === "ready" && mode === "lesson" && (
          <>
            <header className="mt-4 mb-6">
              <p className="text-sm font-medium tracking-wide text-accent uppercase">
                Урок
              </p>
              <h1 className="mt-1 font-heading text-3xl font-semibold">
                {state.data.chapter.title}
              </h1>
              {!state.data.validated && (
                <p className="mt-2 text-sm text-foreground/70">
                  Урок не прошёл автопроверку литовского — возможны неточности.
                </p>
              )}
            </header>

            {state.data.lesson.theory?.length ? (
              // новый формат: разделы с мини-проверками между объяснениями
              <div className="space-y-4">
                {state.data.lesson.theory.map((section, i) => (
                  <section key={i} className="rounded-2xl bg-surface p-6 shadow-sm">
                    <div className="lesson-theory">
                      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                        {section.text}
                      </ReactMarkdown>
                    </div>
                    <InlineCheck items={sectionChecks(section)} />
                  </section>
                ))}
              </div>
            ) : (
              <section className="lesson-theory rounded-2xl bg-surface p-6 shadow-sm">
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                  {state.data.lesson.grammar ?? ""}
                </ReactMarkdown>
              </section>
            )}

            <section className="mt-6">
              <h2 className="mb-3 font-heading text-xl font-semibold">Слова</h2>
              <ul className="space-y-3">
                {state.data.lesson.vocab.map((word) => (
                  <li key={word.lt} className="rounded-2xl bg-surface p-4 shadow-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2">
                        <AudioButton
                          wordId={wordIds[word.lt.trim().toLowerCase()]}
                          text={word.lt}
                        />
                        <span className="font-heading text-lg font-semibold">
                          {word.lt}
                        </span>
                      </span>
                      <span className="text-foreground/70">{word.ru}</span>
                    </div>
                    <p className="mt-1 text-sm text-foreground/70 italic">
                      {word.example}
                    </p>
                  </li>
                ))}
              </ul>
            </section>

            {practice && items.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={resumePractice}
                  className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
                >
                  Продолжить практику ({exerciseIndex + 1} из {items.length})
                </button>
                <button
                  type="button"
                  onClick={() => void startPractice()}
                  disabled={practiceLoading}
                  className="mt-3 w-full text-sm text-foreground/70 hover:text-foreground disabled:opacity-40"
                >
                  {practiceLoading ? "Собираю новую практику…" : "Начать практику заново"}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void startPractice()}
                disabled={practiceLoading}
                className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
              >
                {practiceLoading ? "Собираю практику…" : "К практике"}
              </button>
            )}
            {practiceError && (
              <p className="mt-2 text-sm text-danger">
                Не удалось собрать практику. Попробуй ещё раз.
              </p>
            )}
            {!(state.data.lesson as LessonContentStored).cloze?.length && (
              <button
                type="button"
                disabled={clozeBusy}
                onClick={() => void generateCloze()}
                className="mt-3 w-full rounded-xl border border-accent/40 bg-surface px-4 py-3 font-medium text-accent disabled:opacity-50"
              >
                {clozeBusy
                  ? "Сочиняю cloze-предложения… это около минуты"
                  : "✨ Дозаработать cloze-предложения"}
              </button>
            )}
            {state.data.chapter.status === "done" && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void refreshExercises()}
                className="mt-3 w-full rounded-xl border border-accent/40 bg-surface px-4 py-3 font-medium text-accent disabled:opacity-50"
              >
                {refreshing
                  ? "Готовлю новые упражнения… это пара минут"
                  : "Повторить с новыми упражнениями"}
              </button>
            )}
            {refreshError && (
              <p className="mt-2 text-sm text-danger">
                Не удалось сгенерировать новый набор. Попробуй ещё раз.
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
