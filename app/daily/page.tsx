"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ChoiceExercise from "@/components/ChoiceExercise";
import WordIntro from "@/components/WordIntro";
import AssembleExercise from "@/components/AssembleExercise";
import Confetti from "@/components/Confetti";
import InputTask from "@/components/InputTask";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import WhyButton from "@/components/WhyButton";
import MatchGame from "@/components/MatchGame";
import LetterAssemble from "@/components/LetterAssemble";
import SpeakTask from "@/components/SpeakTask";
import { recordingSupported } from "@/lib/speech";
import { buildDailySession, type DailyItem, type DailyWord } from "@/lib/daily";
import { scrollToTask } from "@/lib/scrollToTask";
import { loadModeHistory, saveModeHistory } from "@/lib/modeScheduler";
import { GRADUATION_MODES } from "@/lib/session";
import { checkEnding } from "@/lib/morph/ending";
import { checkTransformAnswer } from "@/lib/morph/transform";
import { checkClozeAnswer } from "@/lib/morph/cloze";
import { checkLtAnswer, checkRuAnswer, verdictToRating } from "@/lib/typedReview";
import { blankLemmaForm, splitExample, usefulExample } from "@/lib/wordCloze";
import type { SrsRating } from "@/lib/srs";
import type { MistakeLike } from "@/lib/mistakeRouting";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type ClientSettings,
} from "@/lib/clientSettings";
import { loadStrictMode, saveStrictMode } from "@/lib/strictMode";
import {
  SessionArrows,
  SessionBanners,
  StrictToggle,
  type StrictBlock,
} from "@/components/SessionNav";
import { buildTranslationChoice } from "@/lib/choiceOptions";
import { DAILY_KEY, parseSavedDaily, serializeDaily } from "@/lib/dailySession";
import { playSample, preloadSuccessSound } from "@/lib/sound";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; items: DailyItem[]; dictionary: string[]; ruPool: string[] };

export default function DailyPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_SETTINGS);
  /** передовая: первый ещё не отвеченный индекс */
  const [index, setIndex] = useState(0);
  /** просматриваемый индекс (≤ передовой): назад = повтор без записи */
  const [viewIndex, setViewIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const [results, setResults] = useState<("c" | "w" | null)[]>([]);
  const [strict, setStrict] = useState(false);
  const [strictBlocked, setStrictBlocked] = useState<StrictBlock>(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    // localStorage — только на клиенте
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

  // следующее задание показываем с его начала: иначе на телефоне экран
  // остаётся у кнопки и переход выглядит как «ничего не произошло»
  useEffect(() => {
    scrollToTask(cardRef.current);
  }, [viewIndex, attempt]);

  const load = useCallback(async (size: number, fresh: boolean) => {
    setState({ phase: "loading" });
    // незавершённая сессия этого дня продолжается с того же места
    if (!fresh) {
      try {
        const saved = parseSavedDaily(localStorage.getItem(DAILY_KEY), Date.now());
        if (saved) {
          setState({
            phase: "ready",
            items: saved.items,
            dictionary: saved.dictionary,
            ruPool: saved.ruPool,
          });
          setIndex(saved.index);
          setViewIndex(saved.index);
          setAttempt(0);
          setResults(saved.results);
          setStrictBlocked(false);
          setCorrectCount(saved.correctCount);
          setRevealed(false);
          return;
        }
      } catch {
        // localStorage недоступен — просто собираем заново
      }
    }
    const res = await fetch("/api/daily").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось собрать тренировку дня." });
      return;
    }
    const body = await res.json();
    const items = buildDailySession({
      dueWords: body.dueWords as DailyWord[],
      mistakes: body.mistakes as MistakeLike[],
      sessionSize: size,
      modeHistory: loadModeHistory(),
      speech: recordingSupported(),
      coveredKeys: body.coveredKeys ?? [],
      lessonExercises: body.lessonExercises ?? [],
    });
    const dictionary = body.dictionary ?? [];
    const ruPool = (body.dueWords as DailyWord[]).map((w) => w.ru);
    setState({ phase: "ready", items, dictionary, ruPool });
    if (items.length > 0) {
      try {
        localStorage.setItem(
          DAILY_KEY,
          serializeDaily(
            { items, dictionary, ruPool, index: 0, correctCount: 0, results: [] },
            Date.now(),
          ),
        );
      } catch {
        // некритично
      }
    }
    setIndex(0);
    setViewIndex(0);
    setAttempt(0);
    setResults([]);
    setStrictBlocked(false);
    setCorrectCount(0);
    setRevealed(false);
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load(loadSettings().dailySize, false);
  }, [load]);

  const items = state.phase === "ready" ? state.items : [];
  const item = viewIndex < items.length ? items[viewIndex] : null;
  const done = state.phase === "ready" && items.length > 0 && index >= items.length;
  const dictionary = state.phase === "ready" ? state.dictionary : [];
  const ruPool = state.phase === "ready" ? state.ruPool : [];
  /** повтор — просматриваем уже отвеченное или переигрываем после строгого стопа */
  const firstAttempt = viewIndex >= results.length || results[viewIndex] == null;

  /**
   * Общий шаг: запись результата первой попытки, строгий стоп на неверном,
   * навигация вперёд по истории или по передовой.
   */
  /** Снапшот сессии в localStorage; завершённая сессия — подчистка. */
  const persistDaily = useCallback(
    (nextIndex: number, nextResults: ("c" | "w" | null)[], nextCorrect: number) => {
      if (state.phase !== "ready") return;
    try {
      if (nextIndex >= state.items.length) {
        localStorage.removeItem(DAILY_KEY);
        return;
      }
      localStorage.setItem(
        DAILY_KEY,
        serializeDaily(
          {
            items: state.items,
            dictionary: state.dictionary,
            ruPool: state.ruPool,
            index: nextIndex,
            correctCount: nextCorrect,
            results: nextResults,
          },
          Date.now(),
        ),
      );
    } catch {
      // некритично
    }
    },
    [state],
  );

  function advance(ok: boolean | null, exact: boolean = ok === true) {
    setStrictBlocked(false);
    let nextResults = results;
    let nextCorrect = correctCount;
    if (firstAttempt) {
      if (ok === true) {
        nextCorrect = correctCount + 1;
        setCorrectCount(nextCorrect);
      }
      nextResults = [...results];
      nextResults[viewIndex] = ok === false ? "w" : "c";
      setResults(nextResults);
    }
    // строгий режим: и неверный, и «почти» (опечатка/диакритика) —
    // перепиши точно; счёт и интервалы уже зафиксированы первой попыткой
    if (strict && ok !== null && !exact) {
      setAttempt((n) => n + 1);
      setStrictBlocked(ok === false ? "wrong" : "close");
      setRevealed(false);
      busyRef.current = false;
      persistDaily(index, nextResults, nextCorrect);
      return;
    }
    const nextIndex = viewIndex < index ? index : index + 1;
    if (viewIndex < index) {
      setViewIndex((i) => i + 1);
    } else {
      setIndex(nextIndex);
      setViewIndex(viewIndex + 1);
    }
    setAttempt(0);
    setRevealed(false);
    busyRef.current = false;
    persistDaily(nextIndex, nextResults, nextCorrect);
  }

  function navBack() {
    if (viewIndex === 0) return;
    setViewIndex((i) => i - 1);
    setAttempt(0);
    setRevealed(false);
    setStrictBlocked(false);
  }

  function navForward() {
    if (viewIndex >= index) return;
    setViewIndex((i) => i + 1);
    setAttempt(0);
    setRevealed(false);
    setStrictBlocked(false);
  }

  /** Финальный показ слова → FSRS (только первая попытка, повторы — без записи). */
  async function submitWordRating(
    word: DailyWord,
    final: boolean,
    rating: SrsRating,
    exact: boolean = rating === "good" || rating === "easy",
  ) {
    if (busyRef.current) return;
    busyRef.current = true;
    if (final && firstAttempt) {
      await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: word.id,
          rating,
          direction: "lt_ru",
          desiredRetention: settings.desiredRetention,
        }),
      }).catch(() => null);
    }
    if (firstAttempt && item?.kind === "word" && !item.show.mode && item.show.schedMode) {
      const history = loadModeHistory();
      history[word.id] = item.show.schedMode;
      saveModeHistory(history);
    }
    advance(rating !== "again", exact);
  }

  async function resolveMistake(mistake: MistakeLike, ok: boolean, exact: boolean = ok) {
    if (busyRef.current) return;
    busyRef.current = true;
    if (ok && firstAttempt) {
      await fetch("/api/mistake/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: mistake.id }),
      }).catch(() => null);
    }
    advance(ok, exact);
  }

  function grammarWrong(payload: Record<string, unknown>, wordId: number | null) {
    if (!firstAttempt) return; // повтор задания не плодит записи об ошибках
    void fetch("/api/mistake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wordId, kind: "morph", source: "daily", payload }),
    }).catch(() => null);
  }

  /** Промах в урочном упражнении — в очередь ошибок (переспросится). */
  function lessonWrong(payload: Record<string, unknown>) {
    if (!firstAttempt) return;
    void fetch("/api/mistake", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "other", source: "daily-lesson", payload }),
    }).catch(() => null);
  }

  /** Пояснение после ошибки в словарном задании: пример употребления. */
  function exampleNote(w: DailyWord) {
    const example = usefulExample(w.example);
    if (!example) return undefined;
    return (
      <p className="mt-2 rounded-lg bg-foreground/5 px-3 py-2 text-left text-sm text-foreground/80">
        {example}
      </p>
    );
  }

  function renderItem(current: DailyItem) {
    switch (current.kind) {
      case "word": {
        const { show } = current;
        const w = show.word;
        const kind =
          show.mode === "typed"
            ? "ru-lt"
            : show.mode === "dictation"
              ? "dictation"
              : show.mode === "choice"
                ? "choice"
                : show.mode === "intro"
                  ? "intro"
                  : (show.schedMode ?? "choice");
        // первая встреча: слово показано целиком, но собрать его нужно самому
        if (kind === "intro") {
          return (
            <WordIntro
              header={`Новое слово · показ ${(show.stage ?? 0) + 1} из ${GRADUATION_MODES.length} · собери слово`}
              lemma={w.lemma}
              ru={w.ru}
              example={usefulExample(w.example)}
              audioUrl={w.audioUrl}
              autoPlay={settings.autoPlay}
              onNext={(ok) => void submitWordRating(w, show.final, ok ? "good" : "again", ok)}
            />
          );
        }
        // пропуск в примере: слово в живой фразе, а не в вакууме
        if (kind === "cloze") {
          const split = w.example ? splitExample(w.example) : null;
          const blanked = split ? blankLemmaForm(split.lt, w.lemma) : null;
          if (split && blanked) {
            return (
              <InputTask
                header="Заполни пропуск в примере"
                prompt={
                  <div>
                    <p className="font-heading text-2xl font-semibold">{blanked.sentence}</p>
                    <p className="mt-1 text-sm text-foreground/70">{split.ru}</p>
                  </div>
                }
                placeholder="слово…"
                check={(input) => checkLtAnswer(input, blanked.answer, { dictionary })}
                correctDisplay={blanked.answer}
                onNext={(v) =>
                  void submitWordRating(w, show.final, verdictToRating(v), v === "correct")
                }
              />
            );
          }
        }
        if (kind === "choice") {
          // выбор перевода вместо самооценки; мало слов — откат к вводу
          const choice = buildTranslationChoice(w.ru, ruPool, show.id * 31 + attempt);
          if (choice) {
            return (
              <div>
                {show.mode && (
                  <p className="mb-3 text-center text-xs font-medium tracking-wide text-accent uppercase">
                    Новое слово · показ {(show.stage ?? 0) + 1} из {GRADUATION_MODES.length}
                  </p>
                )}
                <ChoiceExercise
                  exercise={{
                    question: `Что значит «${w.lemma}»?`,
                    options: choice.options,
                    correct: choice.correct,
                  }}
                  audioUrl={w.audioUrl}
                  autoPlay={settings.autoPlay}
                  onNext={(ok) => void submitWordRating(w, show.final, ok ? "good" : "again")}
                  explain={exampleNote(w)}
                />
              </div>
            );
          }
        }
        if (kind === "choice" || kind === "typed-lt-ru") {
          return (
            <InputTask
              header={
                show.mode
                  ? `Новое слово · показ ${(show.stage ?? 0) + 1} из ${GRADUATION_MODES.length} · переведи на русский`
                  : "Переведи на русский"
              }
              prompt={<p className="font-heading text-3xl font-semibold">{w.lemma}</p>}
              audioUrl={w.audioUrl}
              placeholder="перевод…"
              check={(input) => checkRuAnswer(input, w.ru)}
              correctDisplay={w.ru}
              note={exampleNote(w)}
              onNext={(v) => void submitWordRating(w, show.final, verdictToRating(v), v === "correct")}
            />
          );
        }
        if (kind === "ru-lt" || kind === "typed-ru-lt") {
          return (
            <InputTask
              header={
                show.mode
                  ? `Новое слово · показ ${(show.stage ?? 0) + 1} из ${GRADUATION_MODES.length} · впиши по-литовски`
                  : "Впиши по-литовски"
              }
              prompt={<p className="font-heading text-3xl font-semibold">{w.ru}</p>}
              placeholder="žodis…"
              check={(input) => checkLtAnswer(input, w.lemma, { dictionary })}
              correctDisplay={w.lemma}
              note={exampleNote(w)}
              onNext={(v) => void submitWordRating(w, show.final, verdictToRating(v), v === "correct")}
            />
          );
        }
        return (
          <InputTask
            header={show.mode ? `Новое слово · показ ${(show.stage ?? 0) + 1} из ${GRADUATION_MODES.length} · диктант` : "Диктант"}
            prompt={<p className="text-4xl">🎧</p>}
            audioUrl={w.audioUrl}
            audioWordId={w.id}
            placeholder="ką girdi…"
            check={(input) => checkLtAnswer(input, w.lemma, { dictionary })}
            correctDisplay={`${w.lemma} — ${w.ru}`}
            note={exampleNote(w)}
            onNext={(v) => void submitWordRating(w, show.final, verdictToRating(v), v === "correct")}
          />
        );
      }
      case "mistake": {
        const m = current.mistake;
        const p = m.payload;
        // прошлая ошибка на выбор варианта — переспрашиваем тем же вопросом
        if (
          Array.isArray(p.options) &&
          typeof p.correct === "number" &&
          typeof p.question === "string"
        ) {
          return (
            <div>
              <p className="mb-3 text-center text-sm font-medium tracking-wide text-danger uppercase">
                Работа над ошибкой
              </p>
              <ChoiceExercise
                exercise={{
                  question: p.question,
                  options: p.options.map(String),
                  correct: p.correct,
                }}
                onNext={(ok) => void resolveMistake(m, ok)}
                explain={
                  <WhyButton
                    lemma={String(p.lemma ?? p.options[p.correct])}
                    form={String(p.options[p.correct])}
                    hint={p.question}
                  />
                }
              />
            </div>
          );
        }
        // вопрос с текстовым ответом (пропуск в фразе и т.п.)
        if (typeof p.question === "string" && typeof p.correct === "string") {
          const expected = p.correct;
          return (
            <InputTask
              header="Работа над ошибкой"
              prompt={
                <div>
                  <p className="font-heading text-2xl font-semibold">{p.question}</p>
                  {typeof p.ru === "string" && (
                    <p className="mt-1 text-sm text-foreground/70">{p.ru}</p>
                  )}
                </div>
              }
              placeholder="ответ…"
              check={(input) => checkLtAnswer(input, expected, { dictionary })}
              correctDisplay={expected}
              why={{
                lemma: typeof p.lemma === "string" ? p.lemma : expected,
                form: expected,
                hint: p.question,
              }}
              onNext={(v) => void resolveMistake(m, v !== "wrong", v === "correct")}
            />
          );
        }
        // слово: переведи с русского на литовский, как в исходном задании
        if (typeof p.lemma === "string" && typeof p.ru === "string") {
          const lemma = p.lemma;
          return (
            <InputTask
              header="Работа над ошибкой · впиши по-литовски"
              prompt={<p className="font-heading text-3xl font-semibold">{p.ru}</p>}
              placeholder="žodis…"
              check={(input) => checkLtAnswer(input, lemma, { dictionary })}
              correctDisplay={lemma}
              onNext={(v) => void resolveMistake(m, v !== "wrong", v === "correct")}
            />
          );
        }
        // нет данных для автопроверки — старая карточка-самопроверка
        const front = String(p.lemma ?? p.question ?? "");
        const back = String(p.ru ?? p.correct ?? "");
        return (
          <div className="text-center">
            <p className="text-sm font-medium tracking-wide text-danger uppercase">
              Работа над ошибкой
            </p>
            <p className="mt-3 font-heading text-2xl font-semibold">{front}</p>
            {revealed ? (
              <>
                <p className="mt-3 text-lg text-foreground/80">{back}</p>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void resolveMistake(m, false)}
                    className="rounded-xl border border-danger px-4 py-3 font-medium text-danger"
                  >
                    Ещё нет
                  </button>
                  <button
                    type="button"
                    onClick={() => void resolveMistake(m, true)}
                    className="rounded-xl border border-success px-4 py-3 font-medium text-success"
                  >
                    Вспомнил
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="mt-5 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
              >
                Показать ответ
              </button>
            )}
          </div>
        );
      }
      case "form-choice":
        return (
          <div>
            <p className="mb-3 text-center text-sm text-foreground/70">Выбери форму</p>
            <ChoiceExercise
              exercise={current.exercise}
              onNext={(ok) => {
                if (!ok) {
                  grammarWrong(
                    {
                      lemma: current.exercise.lemma,
                      targetKey: current.exercise.targetKey,
                      question: current.exercise.question,
                      correct: current.exercise.options[current.exercise.correct],
                    },
                    current.exercise.wordId,
                  );
                }
                advance(ok);
              }}
              explain={
                <WhyButton
                  lemma={current.exercise.lemma}
                  form={current.exercise.options[current.exercise.correct]}
                  hint={current.exercise.question}
                />
              }
            />
          </div>
        );
      case "ending":
        return (
          <InputTask
            header="Заполни окончание"
            prompt={<p className="font-heading text-lg">{current.exercise.question}</p>}
            inputPrefix={current.exercise.stem}
            check={(input) =>
              checkEnding(input, current.exercise.ending, current.exercise.paradigmEndings)
            }
            correctDisplay={current.exercise.stem + current.exercise.ending}
            why={{
              lemma: current.exercise.lemma,
              form: current.exercise.stem + current.exercise.ending,
              hint: current.exercise.question,
            }}
            onNext={(v) => {
              if (v === "wrong") {
                grammarWrong(
                  {
                    lemma: current.exercise.lemma,
                    targetKey: current.exercise.targetKey,
                    correct: current.exercise.stem + current.exercise.ending,
                  },
                  current.exercise.wordId,
                );
              }
              advance(v !== "wrong", v === "correct");
            }}
          />
        );
      case "transform":
        return (
          <InputTask
            header="Преобразуй форму"
            prompt={
              <div>
                <p className="font-heading text-3xl font-semibold">{current.task.given}</p>
                <p className="mt-1 text-xs text-foreground/70">{current.task.fromLabel}</p>
                <p className="mt-3 text-sm">
                  → <span className="font-medium text-accent">{current.task.toLabel}</span>
                </p>
              </div>
            }
            placeholder="нужная форма…"
            check={(input) => checkTransformAnswer(input, current.task)}
            correctDisplay={current.task.expected}
            why={{ lemma: current.task.lemma, form: current.task.expected, hint: current.task.toLabel }}
            onNext={(v) => {
              if (v === "wrong") {
                grammarWrong(
                  {
                    lemma: current.task.lemma,
                    targetKey: current.task.toKey,
                    correct: current.task.expected,
                  },
                  current.task.wordId,
                );
              }
              advance(v !== "wrong", v === "correct");
            }}
          />
        );
      case "cloze":
        return (
          <InputTask
            header={`Управление · ${current.task.template.governor}`}
            prompt={
              <div>
                <p className="font-heading text-2xl font-semibold">{current.task.template.lt}</p>
                <p className="mt-1 text-sm text-foreground/70">{current.task.template.ru}</p>
                <p className="mt-3 text-lg">
                  <span className="font-medium">{current.task.lemma}</span>
                  <span className="text-foreground/70"> ({current.task.ru})</span>
                  {current.task.plural && <span className="ml-2 text-sm text-accent">мн. ч.</span>}
                </p>
              </div>
            }
            placeholder="форма…"
            check={(input) => checkClozeAnswer(input, current.task)}
            correctDisplay={current.task.expected}
            why={{
              lemma: current.task.lemma,
              form: current.task.expected,
              hint: current.task.template.governor,
            }}
            onNext={(v) => {
              if (v === "wrong") {
                grammarWrong(
                  {
                    lemma: current.task.lemma,
                    targetKey: current.task.targetKey,
                    correct: current.task.expected,
                  },
                  current.task.wordId,
                );
              }
              advance(v !== "wrong", v === "correct");
            }}
          />
        );
      case "lesson-choice":
        return (
          <div>
            <p className="mb-3 text-center text-sm text-foreground/70">Из пройденного урока</p>
            <ChoiceExercise
              exercise={current.exercise}
              onNext={(ok) => {
                if (!ok) {
                  lessonWrong({
                    question: current.exercise.question,
                    options: current.exercise.options,
                    correct: current.exercise.correct,
                  });
                }
                advance(ok);
              }}
              explain={
                <WhyButton
                  lemma={current.exercise.options[current.exercise.correct]}
                  form={current.exercise.options[current.exercise.correct]}
                  hint={current.exercise.question}
                />
              }
            />
          </div>
        );
      case "lesson-assemble":
        return (
          <div>
            <p className="mb-3 text-center text-sm text-foreground/70">Из пройденного урока</p>
            <AssembleExercise
              exercise={current.exercise}
              onNext={(ok) => {
                if (!ok) {
                  lessonWrong({ question: current.exercise.ru, correct: current.exercise.lt });
                }
                advance(ok);
              }}
            />
          </div>
        );
      case "match":
        return (
          <div>
            <MatchGame pairs={current.pairs} onDone={() => advance(true)} />
          </div>
        );
      case "assemble-word":
        return (
          <LetterAssemble
            lemma={current.word.lemma}
            ru={current.word.ru}
            onNext={(ok) => advance(ok)}
          />
        );
      case "speak":
        return (
          <SpeakTask
            lemma={current.word.lemma}
            ru={current.word.ru}
            wordId={current.word.id}
            onNext={(ok) => advance(ok)}
          />
        );
    }
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          {state.phase === "ready" && items.length > 0 && !done && (
            <span className="text-sm text-foreground/70">
              {viewIndex + 1} / {items.length}
            </span>
          )}
        </div>

        {state.phase === "ready" && items.length > 0 && !done && (
          <>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-foreground/10">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${(index / items.length) * 100}%` }}
              />
            </div>
            <SessionBanners
              result={viewIndex < index ? (results[viewIndex] ?? null) : null}
              strictBlocked={strictBlocked}
            />
          </>
        )}

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю тренировку дня…" />
          </div>
        )}

        {state.phase === "error" && (
          <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{state.message}</p>
            <button
              type="button"
              onClick={() => void load(settings.dailySize, false)}
              className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
            >
              Попробовать ещё раз
            </button>
          </div>
        )}

        {state.phase === "ready" && items.length === 0 && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="cheer" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">На сегодня всё!</p>
            <p className="mt-2 text-sm text-foreground/70">
              Ни повторов, ни ошибок. Загляни позже или открой новый урок.
            </p>
          </div>
        )}

        {done && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            <Confetti />
            <div className="flex justify-center">
              <Mascot mood="cheer" size={110} />
            </div>
            <p className="mt-2 font-heading text-3xl font-semibold text-success">
              Тренировка дня готова!
            </p>
            <p className="mt-2 text-foreground/70">
              Зачтено {correctCount} из {items.length}
            </p>
            <button
              type="button"
              onClick={() => void load(settings.dailySize, true)}
              className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Ещё одна сессия
            </button>
          </div>
        )}

        {item && !done && (
          <div
            key={`${viewIndex}:${attempt}`}
            ref={cardRef}
            className="card-enter mt-4 rounded-2xl bg-surface p-6 shadow-sm"
          >
            {renderItem(item)}
          </div>
        )}

        {item && !done && (
          <div className="mt-3">
            <SessionArrows
              viewIndex={viewIndex}
              frontier={index}
              onBack={navBack}
              onForward={navForward}
            />
          </div>
        )}

        {state.phase === "ready" && (
          <div className="mt-8 rounded-2xl bg-surface p-4 text-sm shadow-sm">
            <div className="mb-3">
              <StrictToggle
                strict={strict}
                onChange={(on) => {
                  setStrict(on);
                  saveStrictMode(on);
                }}
              />
            </div>
            <label className="mb-3 flex cursor-pointer items-center justify-between gap-3">
              <span className="text-foreground/70">Звук при верном ответе</span>
              <input
                type="checkbox"
                checked={settings.successSound}
                onChange={(e) => {
                  updateSettings({ successSound: e.target.checked });
                  if (e.target.checked) playSample(); // предпрослушка жителя
                }}
                className="h-4 w-4 accent-[var(--color-accent)]"
              />
            </label>
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="retention" className="text-foreground/70">
                Целевое удержание: {Math.round(settings.desiredRetention * 100)}%
              </label>
              <input
                id="retention"
                type="range"
                min={80}
                max={95}
                step={1}
                value={Math.round(settings.desiredRetention * 100)}
                onChange={(e) =>
                  updateSettings({ desiredRetention: Number(e.target.value) / 100 })
                }
                className="w-40 accent-[var(--color-accent)]"
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-foreground/70">Размер сессии</span>
              <span className="flex gap-1">
                {[15, 25, 40].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      updateSettings({ dailySize: n });
                      void load(n, true);
                    }}
                    className={`rounded-full px-3.5 py-2 text-xs font-medium ${
                      settings.dailySize === n
                        ? "bg-accent text-accent-ink"
                        : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </span>
            </div>
            <p className="mt-2 text-xs text-foreground/70">
              Ниже удержание — реже повторы и длиннее интервалы; выше — наоборот.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
