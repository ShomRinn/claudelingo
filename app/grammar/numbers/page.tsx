"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ChoiceExercise from "@/components/ChoiceExercise";
import InputTask from "@/components/InputTask";
import WordIntro from "@/components/WordIntro";
import Spinner from "@/components/Spinner";
import Mascot from "@/components/Mascot";
import Confetti from "@/components/Confetti";
import SessionSettings from "@/components/SessionSettings";
import { SessionBanners, type StrictBlock } from "@/components/SessionNav";
import { enqueueAnswer } from "@/lib/answerOutbox";
import { loadStrictMode, saveStrictMode } from "@/lib/strictMode";
import { preloadSuccessSound } from "@/lib/sound";
import { scrollToTask } from "@/lib/scrollToTask";
import { isLearned } from "@/lib/learned";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type ClientSettings,
} from "@/lib/clientSettings";
import {
  FEMININE_EXAMPLES,
  NUMBER_ITEMS,
  answerText,
  checkDigits,
  checkNumberWords,
  choiceOptions,
  planNumberSession,
  spokenText,
  stageSummaries,
  withRetry,
  type NumberShow,
  type ProgressMap,
} from "@/lib/skills/numbers";
import { progressFromRows, withAnswer, type SkillRow } from "@/lib/skills/progress";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; progress: ProgressMap; queue: NumberShow[]; index: number };

/** Сколько ждать озвучку, прежде чем показать задание без неё. */
const AUDIO_WAIT_MS = 5000;

/** Задания, где число звучит: озвучка нужна до показа. */
function needsAudio(show: NumberShow): boolean {
  return show.mode === "intro" || show.mode === "dictation" || show.mode === "reading";
}

function audioKey(show: NumberShow): string {
  return spokenText(show.item, show.value);
}

export default function NumbersPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_SETTINGS);
  const [strict, setStrict] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [strictBlocked, setStrictBlocked] = useState<StrictBlock>(false);
  const [score, setScore] = useState({ total: 0, correct: 0 });
  /** озвучка по тексту: url, null — не получилась */
  const [audio, setAudio] = useState<Record<string, string | null>>({});
  const requested = useRef(new Set<string>());
  /** засчитывается только первая попытка на задании */
  const scoredRef = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(loadSettings());
    setStrict(loadStrictMode());
    preloadSuccessSound();
  }, []);

  function updateSettings(patch: Partial<ClientSettings>) {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }

  const load = useCallback(async () => {
    const res = await fetch("/api/skills?prefix=num").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить прогресс." });
      return;
    }
    const body = (await res.json()) as { items: SkillRow[] };
    const progress = progressFromRows(body.items);
    setState({ phase: "ready", progress, queue: planNumberSession(progress), index: 0 });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const show =
    state.phase === "ready" && state.index < state.queue.length ? state.queue[state.index] : null;
  const queue = state.phase === "ready" ? state.queue : null;

  // озвучка всего занятия — сразу, параллельно: иначе каждое новое
  // задание ждёт генерацию звука по несколько секунд
  useEffect(() => {
    if (!queue) return;
    for (const s of queue) {
      if (!needsAudio(s)) continue;
      const text = audioKey(s);
      if (requested.current.has(text)) continue;
      requested.current.add(text);
      void fetch(`/api/tts?text=${encodeURIComponent(text)}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((body: { url?: string } | null) =>
          setAudio((prev) => ({ ...prev, [text]: body?.url ?? null })),
        );
    }
  }, [queue]);

  // звук не пришёл за AUDIO_WAIT_MS — задание показывается без него
  const [gaveUpOn, setGaveUpOn] = useState<number | null>(null);
  const showUid = show?.uid ?? null;
  const pendingAudio = show !== null && needsAudio(show) && !(audioKey(show) in audio);
  useEffect(() => {
    if (!pendingAudio || showUid === null) return;
    const timer = setTimeout(() => setGaveUpOn(showUid), AUDIO_WAIT_MS);
    return () => clearTimeout(timer);
  }, [pendingAudio, showUid]);

  function next(ok: boolean | null, exact: boolean = ok !== false) {
    if (state.phase !== "ready" || !show) return;
    setStrictBlocked(false);
    let { progress, queue } = state;
    const firstTry = !scoredRef.current;
    // знакомство — это списывание с образца, в счёт «выучено» не идёт
    if (ok !== null && firstTry && show.mode !== "intro") {
      scoredRef.current = true;
      enqueueAnswer("/api/skills/answer", { key: show.item.key, correct: ok });
      progress = withAnswer(progress, show.item.key, ok);
      setScore((s) => ({ total: s.total + 1, correct: s.correct + (ok ? 1 : 0) }));
      if (!ok) queue = withRetry(queue, state.index, show);
    }
    if (strict && ok !== null && !exact) {
      setState({ ...state, progress, queue });
      setAttempt((n) => n + 1);
      setStrictBlocked(ok === false ? "wrong" : "close");
      return;
    }
    scoredRef.current = false;
    setAttempt(0);
    setState({ ...state, progress, queue, index: state.index + 1 });
    scrollToTask(cardRef.current);
  }

  function restart() {
    if (state.phase !== "ready") return;
    setScore({ total: 0, correct: 0 });
    setState({ ...state, queue: planNumberSession(state.progress), index: 0 });
  }

  function renderTask(s: NumberShow) {
    const text = answerText(s.item, s.value);
    const spoken = spokenText(s.item, s.value);
    const example = s.item.kind === "feminine" ? FEMININE_EXAMPLES[s.value] : undefined;
    const audioUrl = needsAudio(s) ? (audio[audioKey(s)] ?? null) : null;
    const exampleLine = example && (
      <p className="mt-2 text-sm text-foreground/70">
        {s.value} {example.ru} — {text} {example.lt}
      </p>
    );

    switch (s.mode) {
      case "intro":
        return (
          <WordIntro
            header="Новое число · повтори по образцу"
            lemma={text}
            ru={String(s.value)}
            example={example ? `${text} ${example.lt} — ${s.value} ${example.ru}` : null}
            audioUrl={audioUrl}
            autoPlay={settings.autoPlay}
            onNext={(ok) => next(ok)}
          />
        );
      case "choice": {
        const { options, correct } = choiceOptions(s.item, s.value, seededFor(s));
        return (
          <ChoiceExercise
            exercise={{
              question: example
                ? `${s.value} ${example.ru}: ___ ${example.lt}`
                : `Как по-литовски ${s.value}?`,
              options,
              correct,
            }}
            onNext={(ok) => next(ok)}
            explain={exampleLine}
          />
        );
      }
      case "typed":
        return (
          <InputTask
            header="Напиши словами"
            prompt={
              <div>
                <p className="font-heading text-5xl font-semibold">{s.value}</p>
                {example && (
                  <p className="mt-2 text-lg">
                    ___ {example.lt} <span className="text-foreground/60">({s.value} {example.ru})</span>
                  </p>
                )}
              </div>
            }
            autoPlay={false}
            placeholder="žodžiais…"
            check={(input) => checkNumberWords(input, text)}
            correctDisplay={text}
            onNext={(v) => next(v !== "wrong", v === "correct")}
          />
        );
      case "dictation":
        return (
          <InputTask
            header="Напиши цифрами, что слышишь"
            prompt={<p className="text-4xl">🎧</p>}
            audioUrl={audioUrl}
            autoPlay
            placeholder="123"
            check={(input) => (checkDigits(input, s.value) ? "correct" : "wrong")}
            correctDisplay={`${s.value} — ${spoken}`}
            onNext={(v) => next(v === "correct")}
          />
        );
      case "reading":
        return (
          <InputTask
            header="Напиши цифрами"
            prompt={<p className="font-heading text-3xl font-semibold [overflow-wrap:anywhere]">{spoken}</p>}
            audioUrl={audioUrl}
            autoPlay={settings.autoPlay}
            placeholder="123"
            check={(input) => (checkDigits(input, s.value) ? "correct" : "wrong")}
            correctDisplay={String(s.value)}
            onNext={(v) => next(v === "correct")}
          />
        );
    }
  }

  // решение «без звука» держится до конца задания, даже если звук пришёл позже
  const noAudio = showUid !== null && gaveUpOn === showUid;
  const waitingAudio = pendingAudio && !noAudio;
  // озвучки нет — диктант без звука невозможен, даём читать
  const shown: NumberShow | null =
    show &&
    show.mode === "dictation" &&
    (audio[audioKey(show)] === null || noAudio)
      ? { ...show, mode: "reading" }
      : show;

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/grammar" className="text-sm text-foreground/70 hover:text-foreground">
            ← Числа и грамматика
          </Link>
          {state.phase === "ready" && show && (
            <span className="text-sm text-foreground/70">
              {state.index + 1} / {state.queue.length}
            </span>
          )}
        </div>
        <h1 className="mt-4 font-heading text-3xl font-semibold">Числа</h1>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю занятие…" />
          </div>
        )}
        {state.phase === "error" && <p className="mt-6 text-danger">{state.message}</p>}

        {state.phase === "ready" && show && (
          <>
            <SessionBanners result={null} strictBlocked={strictBlocked} />
            <div
              ref={cardRef}
              key={`${show.uid}:${attempt}${waitingAudio ? ":wait" : ""}`}
              className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm"
            >
              {waitingAudio || !shown ? (
                <p className="py-10 text-sm text-foreground/70">Готовлю озвучку…</p>
              ) : (
                renderTask(shown)
              )}
            </div>
          </>
        )}

        {state.phase === "ready" && !show && (
          <div className="mt-6 rounded-2xl bg-surface p-8 text-center shadow-sm">
            {score.total > 0 && score.correct === score.total && <Confetti />}
            <Mascot mood="happy" size={110} className="mx-auto" />
            <p className="mt-4 font-heading text-2xl font-semibold">Занятие закончено</p>
            <p className="mt-2 text-foreground/70">
              верно с первого раза: {score.correct} из {score.total}
            </p>
            <button
              type="button"
              onClick={restart}
              className="mt-6 rounded-xl bg-accent px-6 py-3 font-medium text-accent-ink shadow-sm"
            >
              Ещё занятие
            </button>
          </div>
        )}

        {state.phase === "ready" && <StagesProgress progress={state.progress} />}

        {state.phase === "ready" && (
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
          />
        )}
      </div>
    </main>
  );
}

/** Варианты выбора не должны перемешиваться при каждой перерисовке. */
function seededFor(s: NumberShow): () => number {
  let seed = (s.uid * 7919 + s.value * 104729) % 2147483647 || 1;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function StagesProgress({ progress }: { progress: ProgressMap }) {
  const stages = stageSummaries(progress);
  const learnedAll = NUMBER_ITEMS.filter((i) => {
    const c = progress.get(i.key);
    return c ? isLearned(c) : false;
  }).length;
  return (
    <section className="mt-8 rounded-2xl bg-surface p-5 shadow-sm">
      <h2 className="font-heading text-lg font-semibold">
        Прогресс · выучено {learnedAll} из {NUMBER_ITEMS.length}
      </h2>
      <p className="mt-1 text-xs text-foreground/60">
        Число выучено после 5 верных ответов подряд при точности от 80%. Следующая ступень
        открывается, когда текущая выучена на 80%.
      </p>
      <ul className="mt-3 space-y-3">
        {stages.map((s) => {
          const pct = (n: number) => (s.total ? (n / s.total) * 100 : 0);
          return (
            <li key={s.index} className={s.unlocked ? "" : "opacity-50"}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-medium [overflow-wrap:anywhere]">
                  {s.unlocked ? "" : "🔒 "}
                  {s.title}
                </span>
                <span className="text-xs text-foreground/70">
                  {s.learned} из {s.total}
                  {s.inWork > 0 && <> · учится {s.inWork}</>}
                </span>
              </div>
              <div className="mt-1 flex h-2 w-full overflow-hidden rounded-full bg-foreground/10">
                <div className="h-full bg-success" style={{ width: `${pct(s.learned)}%` }} />
                <div className="h-full bg-accent" style={{ width: `${pct(s.inWork)}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
