"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import Spinner from "./Spinner";
import Mascot from "./Mascot";
import Confetti from "./Confetti";
import SessionSettings from "./SessionSettings";
import { SessionBanners, type StrictBlock } from "./SessionNav";
import { enqueueAnswer } from "@/lib/answerOutbox";
import { loadStrictMode, saveStrictMode } from "@/lib/strictMode";
import { preloadSuccessSound } from "@/lib/sound";
import { scrollToTask } from "@/lib/scrollToTask";
import { ttsQueue } from "@/lib/ttsQueue";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type ClientSettings,
} from "@/lib/clientSettings";
import type { ProgressMap, SkillShow, StageSummary } from "@/lib/skills/engine";
import { progressFromRows, withAnswer, type SkillRow } from "@/lib/skills/progress";

/** Сколько ждать озвучку, прежде чем показать задание без неё. */
const AUDIO_WAIT_MS = 8000;

export type TaskApi = {
  /** ответ дан: ok=null — не в счёт; exact=false в строгом режиме не пускает дальше */
  next: (ok: boolean | null, exact?: boolean) => void;
  /** озвучка задания (null — нет или не получилась) */
  audioUrl: string | null;
  autoPlay: boolean;
  /** стабильный для показа генератор: варианты не перемешиваются при перерисовке */
  rng: () => number;
};

type Props<S extends SkillShow, C> = {
  title: string;
  /** префикс ключей прогресса (num, q…) */
  prefix: string;
  /** что ещё нужно заданиям (слова из словаря и т.п.) */
  loadContext: () => Promise<C>;
  plan: (progress: ProgressMap, ctx: C) => S[];
  summarize: (progress: ProgressMap, ctx: C) => StageSummary[];
  retry: (queue: S[], index: number, show: S) => S[];
  /** текст озвучки задания; null — звук не нужен */
  audioText: (show: S, ctx: C) => string | null;
  /** звука нет — чем заменить задание (диктант → чтение); null — показывать как есть */
  withoutAudio?: (show: S) => S | null;
  renderTask: (show: S, ctx: C, api: TaskApi) => ReactNode;
  /** что сказать, если заниматься не на чем */
  emptyText?: string;
  unitHint: string;
};

type State<S, C> =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; ctx: C; progress: ProgressMap; queue: S[]; index: number };

/**
 * Занятие тренажёра вне словаря: очередь заданий, счёт первой попытки,
 * строгий режим, возврат после ошибки, озвучка заранее, шкала ступеней.
 */
export default function SkillTrainer<S extends SkillShow, C>(props: Props<S, C>) {
  const { title, prefix, loadContext, plan, summarize, retry, audioText, withoutAudio, renderTask } =
    props;
  const [state, setState] = useState<State<S, C>>({ phase: "loading" });
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_SETTINGS);
  const [strict, setStrict] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [strictBlocked, setStrictBlocked] = useState<StrictBlock>(false);
  const [score, setScore] = useState({ total: 0, correct: 0 });
  /** озвучка по тексту: url, null — не получилась */
  const [audio, setAudio] = useState<Record<string, string | null>>({});
  const requested = useRef(new Set<string>());
  /** засчитывается только первая попытка на задании */
  const [scored, setScored] = useState(false);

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
    const res = await fetch(`/api/skills?prefix=${prefix}`).catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить прогресс." });
      return;
    }
    const body = (await res.json()) as { items: SkillRow[] };
    let ctx: C;
    try {
      ctx = await loadContext();
    } catch {
      setState({ phase: "error", message: "Не удалось загрузить материал для занятия." });
      return;
    }
    const progress = progressFromRows(body.items);
    setState({ phase: "ready", ctx, progress, queue: plan(progress, ctx), index: 0 });
    // функции-пропсы стабильны на время жизни страницы
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefix]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const ready = state.phase === "ready" ? state : null;
  const show = ready && ready.index < ready.queue.length ? ready.queue[ready.index] : null;
  const queue = ready?.queue ?? null;
  const ctx = ready?.ctx;

  // озвучка всего занятия — сразу, параллельно: иначе каждое новое
  // задание ждёт генерацию звука по несколько секунд
  useEffect(() => {
    if (!queue || ctx === undefined) return;
    // генерации идут через общую очередь: у ElevenLabs лимит одновременных
    for (const s of queue) {
      const text = audioText(s, ctx);
      if (!text || requested.current.has(text)) continue;
      requested.current.add(text);
      void ttsQueue
        .request(text)
        .then((url) => setAudio((prev) => ({ ...prev, [text]: url })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue, ctx]);

  const showText = show && ctx !== undefined ? audioText(show, ctx) : null;
  const pendingAudio = showText !== null && !(showText in audio);
  // текущее задание — первым в очереди озвучки
  useEffect(() => {
    if (pendingAudio && showText) ttsQueue.prioritize(showText);
  }, [pendingAudio, showText]);

  // звук не пришёл за AUDIO_WAIT_MS — задание показывается без него
  const [gaveUpOn, setGaveUpOn] = useState<number | null>(null);
  const showUid = show?.uid ?? null;
  useEffect(() => {
    if (!pendingAudio || showUid === null) return;
    const timer = setTimeout(() => setGaveUpOn(showUid), AUDIO_WAIT_MS);
    return () => clearTimeout(timer);
  }, [pendingAudio, showUid]);

  function next(ok: boolean | null, exact: boolean = ok !== false) {
    if (!ready || !show) return;
    setStrictBlocked(false);
    let { progress, queue: q } = ready;
    const firstTry = !scored;
    // знакомство — это списывание с образца, в счёт «выучено» не идёт
    if (ok !== null && firstTry && show.mode !== "intro") {
      setScored(true);
      enqueueAnswer("/api/skills/answer", { key: show.item.key, correct: ok });
      progress = withAnswer(progress, show.item.key, ok);
      setScore((s) => ({ total: s.total + 1, correct: s.correct + (ok ? 1 : 0) }));
      if (!ok) q = retry(q, ready.index, show);
    }
    if (strict && ok !== null && !exact) {
      setState({ ...ready, progress, queue: q });
      setAttempt((n) => n + 1);
      setStrictBlocked(ok === false ? "wrong" : "close");
      return;
    }
    setScored(false);
    setAttempt(0);
    setState({ ...ready, progress, queue: q, index: ready.index + 1 });
    scrollToTask(document.querySelector<HTMLElement>("[data-skill-card]"));
  }

  function restart() {
    if (!ready) return;
    setScore({ total: 0, correct: 0 });
    // номера показов в новом занятии начинаются заново — старое решение
    // «показывать без звука» к ним не относится
    setGaveUpOn(null);
    setState({ ...ready, queue: plan(ready.progress, ready.ctx), index: 0 });
  }

  // решение «без звука» держится до конца задания, даже если звук пришёл позже
  const noAudio = showUid !== null && gaveUpOn === showUid;
  const waitingAudio = pendingAudio && !noAudio;
  const audioFailed = showText !== null && (audio[showText] === null || noAudio);
  const shown: S | null = show && audioFailed ? (withoutAudio?.(show) ?? show) : show;
  const audioUrl = showText !== null && !noAudio ? (audio[showText] ?? null) : null;

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/grammar" className="text-sm text-foreground/70 hover:text-foreground">
            ← Числа и грамматика
          </Link>
          {ready && show && (
            <span className="text-sm text-foreground/70">
              {ready.index + 1} / {ready.queue.length}
            </span>
          )}
        </div>
        <h1 className="mt-4 font-heading text-3xl font-semibold">{title}</h1>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю занятие…" />
          </div>
        )}
        {state.phase === "error" && <p className="mt-6 text-danger">{state.message}</p>}

        {ready && show && (
          <>
            <SessionBanners result={null} strictBlocked={strictBlocked} />
            <div
              data-skill-card
              key={`${show.uid}:${attempt}${waitingAudio ? ":wait" : ""}`}
              className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm"
            >
              {waitingAudio || !shown ? (
                <p className="py-10 text-sm text-foreground/70">Готовлю озвучку…</p>
              ) : (
                renderTask(shown, ready.ctx, {
                  next,
                  audioUrl,
                  autoPlay: settings.autoPlay,
                  rng: seededFor(shown),
                })
              )}
            </div>
          </>
        )}

        {ready && !show && ready.queue.length === 0 && (
          <p className="mt-6 rounded-2xl bg-surface p-6 text-sm text-foreground/70 shadow-sm">
            {props.emptyText ?? "Заниматься пока не на чем."}
          </p>
        )}

        {ready && !show && ready.queue.length > 0 && (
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

        {ready && (
          <StagesProgress stages={summarize(ready.progress, ready.ctx)} unitHint={props.unitHint} />
        )}

        {ready && (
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
function seededFor(s: SkillShow): () => number {
  let seed = (s.uid * 7919 + s.value * 104729) % 2147483647 || 1;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function StagesProgress({ stages, unitHint }: { stages: StageSummary[]; unitHint: string }) {
  const learned = stages.reduce((n, s) => n + s.learned, 0);
  const total = stages.reduce((n, s) => n + s.total, 0);
  return (
    <section className="mt-8 rounded-2xl bg-surface p-5 shadow-sm">
      <h2 className="font-heading text-lg font-semibold">
        Прогресс · выучено {learned} из {total}
      </h2>
      <p className="mt-1 text-xs text-foreground/60">
        {unitHint} выучено после 5 верных ответов подряд при точности от 80%. Следующая
        ступень открывается, когда текущая выучена на 80%.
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
