"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ChoiceExercise from "@/components/ChoiceExercise";
import InputTask from "@/components/InputTask";
import LetterAssemble from "@/components/LetterAssemble";
import MatchGame from "@/components/MatchGame";
import SpeakTask from "@/components/SpeakTask";
import Spinner from "@/components/Spinner";
import Mascot from "@/components/Mascot";
import WhyButton from "@/components/WhyButton";
import { checkEnding } from "@/lib/morph/ending";
import { checkTransformAnswer } from "@/lib/morph/transform";
import { checkClozeAnswer } from "@/lib/morph/cloze";
import { checkLtAnswer, checkRuAnswer } from "@/lib/typedReview";
import { usefulExample } from "@/lib/wordCloze";
import { isLearned } from "@/lib/learned";
import { scrollToTask } from "@/lib/scrollToTask";
import { recordingSupported } from "@/lib/speech";
import { preloadSuccessSound } from "@/lib/sound";
import SessionSettings from "@/components/SessionSettings";
import { SessionBanners, type StrictBlock } from "@/components/SessionNav";
import { loadStrictMode, saveStrictMode } from "@/lib/strictMode";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type ClientSettings,
} from "@/lib/clientSettings";
import {
  lessonKey,
  nextMarathonTask,
  type MarathonTask,
  type MarathonWord,
} from "@/lib/marathon";
import type { LessonPoolExercise } from "@/lib/lessonPool";
import AssembleExercise from "@/components/AssembleExercise";

const BEST_KEY = "marathon-best-v1";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | {
      phase: "ready";
      words: MarathonWord[];
      ruPool: string[];
      dictionary: string[];
      coveredKeys: string[];
      lessonExercises: LessonPoolExercise[];
    };

/**
 * Марафон: бесконечные задания по пройденным темам всеми доступными
 * типами. Серия верных подряд — главный счёт; ошибка обнуляет серию,
 * но линия продолжается. В интервалы повторений ничего не пишется.
 */
export default function MarathonPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [task, setTask] = useState<MarathonTask | null>(null);
  const [step, setStep] = useState(0);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const [total, setTotal] = useState(0);
  const [correctTotal, setCorrectTotal] = useState(0);
  const lastWordRef = useRef<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_SETTINGS);
  /** строгий режим: задание повторяется, пока ответ не станет точным */
  const [strict, setStrict] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [strictBlocked, setStrictBlocked] = useState<StrictBlock>(false);
  /** серия и счёт считаются по первой попытке — повтор их не двигает */
  const scoredRef = useRef(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(loadSettings());
    setStrict(loadStrictMode());
  }, []);

  function updateSettings(patch: Partial<ClientSettings>) {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }

  useEffect(() => {
    // localStorage — только на клиенте
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setBest(Number(localStorage.getItem(BEST_KEY)) || 0);
    } catch {
      // недоступен — рекорд с нуля
    }
    preloadSuccessSound();
  }, []);

  const load = useCallback(async () => {
    setState({ phase: "loading" });
    const res = await fetch("/api/vocab?full=1").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить словарь." });
      return;
    }
    const body = await res.json();
    // марафон гоняет ПРОЙДЕННОЕ: слова уроков книги (главу прочитали
    // целиком — вся её лексика знакома) и те слова добавленных колод,
    // которые уже доведены до «выучено». Непройденный список слов сюда
    // не попадает: это было бы не повторение, а угадайка
    const words: MarathonWord[] = (
      body.words as {
        id: number;
        lemma: string;
        ru: string;
        example: string | null;
        audio_url: string | null;
        pos: string | null;
        morphology: Record<string, string> | null;
        from_lesson: boolean;
        answers_total: number | null;
        answers_correct: number | null;
        correct_streak: number | null;
      }[]
    )
      .filter((w) => w.from_lesson || isLearned(w))
      .map((w) => ({
      id: w.id,
      lemma: w.lemma,
      ru: w.ru,
      pos: w.pos ?? null,
      morphology: w.morphology ?? null,
      example: w.example,
      audioUrl: w.audio_url,
    }));
    const dictionary = words.flatMap((w) => w.lemma.split("/").map((p) => p.trim()));
    const ruPool = words.map((w) => w.ru);
    const coveredKeys: string[] = body.coveredKeys ?? [];
    const lessonExercises: LessonPoolExercise[] = body.lessonExercises ?? [];
    setState({ phase: "ready", words, ruPool, dictionary, coveredKeys, lessonExercises });
    const first = nextMarathonTask({
      words,
      ruPool,
      coveredKeys,
      lessonExercises,
      speech: recordingSupported(),
      step: 0,
    });
    setTask(first);
    setStep(1);
  }, []);

  // новое задание показываем с его начала (см. lib/scrollToTask)
  useEffect(() => {
    scrollToTask(cardRef.current);
  }, [step]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  /**
   * Ответ дан: серия, счётчики, следующее задание. ok=null — не в счёт.
   * exact=false (опечатка, диакритика) в строгом режиме не пускает дальше.
   */
  function next(ok: boolean | null, exact: boolean = ok !== false) {
    if (state.phase !== "ready") return;
    setStrictBlocked(false);
    const firstTry = !scoredRef.current;
    if (ok !== null && firstTry) {
      scoredRef.current = true;
      setTotal((n) => n + 1);
      if (ok) {
        setCorrectTotal((n) => n + 1);
        setStreak((s) => {
          const nextStreak = s + 1;
          if (nextStreak > best) {
            setBest(nextStreak);
            try {
              localStorage.setItem(BEST_KEY, String(nextStreak));
            } catch {
              // некритично
            }
          }
          return nextStreak;
        });
      } else {
        setStreak(0);
      }
    }
    // первый ответ по слову идёт в счётчики «выучено» (серия и точность);
    // расписание повторений марафон не трогает
    if (ok !== null && firstTry && task && "word" in task) {
      void fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wordId: task.word.id, correct: ok }),
      }).catch(() => null);
    }
    // строгий режим: остаёмся на задании, пока ответ не станет точным;
    // серия уже зафиксирована первой попыткой
    if (strict && ok !== null && !exact) {
      setAttempt((n) => n + 1);
      setStrictBlocked(ok === false ? "wrong" : "close");
      return;
    }
    scoredRef.current = false;
    setAttempt(0);
    const wordId =
      task && "word" in task ? task.word.id : null;
    lastWordRef.current = wordId;
    const lastLessonKey =
      task && (task.type === "lesson-choice" || task.type === "lesson-assemble")
        ? lessonKey(task.exercise)
        : null;
    setTask(
      nextMarathonTask({
        words: state.words,
        ruPool: state.ruPool,
        coveredKeys: state.coveredKeys,
        lessonExercises: state.lessonExercises,
        lastLessonKey,
        speech: recordingSupported(),
        lastWordId: wordId,
        step,
      }),
    );
    setStep((n) => n + 1);
  }

  function exampleNote(w: MarathonWord) {
    const example = usefulExample(w.example);
    if (!example) return undefined;
    return (
      <p className="mt-2 rounded-lg bg-foreground/5 px-3 py-2 text-left text-sm text-foreground/80">
        {example}
      </p>
    );
  }

  function renderTask(current: MarathonTask) {
    const dictionary = state.phase === "ready" ? state.dictionary : [];
    switch (current.type) {
      case "choice":
        return (
          <ChoiceExercise
            exercise={{
              question: `Что значит «${current.word.lemma}»?`,
              options: current.choice.options,
              correct: current.choice.correct,
            }}
            audioUrl={current.word.audioUrl}
            autoPlay={settings.autoPlay}
            onNext={next}
            explain={exampleNote(current.word)}
          />
        );
      case "typed-ru-lt":
        return (
          <InputTask
            header="Впиши по-литовски"
            prompt={<p className="font-heading text-3xl font-semibold">{current.word.ru}</p>}
            placeholder="žodis…"
            check={(input) => checkLtAnswer(input, current.word.lemma, { dictionary })}
            correctDisplay={current.word.lemma}
            note={exampleNote(current.word)}
            onNext={(v) => next(v !== "wrong", v === "correct")}
          />
        );
      case "typed-lt-ru":
        return (
          <InputTask
            header="Переведи на русский"
            prompt={<p className="font-heading text-3xl font-semibold">{current.word.lemma}</p>}
            audioUrl={current.word.audioUrl}
            autoPlay={settings.autoPlay}
            placeholder="перевод…"
            check={(input) => checkRuAnswer(input, current.word.ru)}
            correctDisplay={current.word.ru}
            note={exampleNote(current.word)}
            onNext={(v) => next(v !== "wrong", v === "correct")}
          />
        );
      case "dictation":
        return (
          <InputTask
            header="Диктант · напиши, что слышишь"
            prompt={<p className="text-4xl">🎧</p>}
            audioUrl={current.word.audioUrl}
            audioWordId={current.word.id}
            placeholder="ką girdi…"
            check={(input) => checkLtAnswer(input, current.word.lemma, { dictionary })}
            correctDisplay={`${current.word.lemma} — ${current.word.ru}`}
            note={exampleNote(current.word)}
            onNext={(v) => next(v !== "wrong", v === "correct")}
          />
        );
      case "assemble":
        return (
          <LetterAssemble
            lemma={current.word.lemma}
            ru={current.word.ru}
            onNext={next}
          />
        );
      case "speak":
        return (
          <SpeakTask
            lemma={current.word.lemma}
            ru={current.word.ru}
            wordId={current.word.id}
            onNext={next}
          />
        );
      case "word-cloze":
        return (
          <InputTask
            header="Заполни пропуск в примере"
            prompt={
              <div>
                <p className="font-heading text-2xl font-semibold">{current.sentence}</p>
                <p className="mt-1 text-sm text-foreground/70">{current.ru}</p>
              </div>
            }
            placeholder="слово…"
            check={(input) => checkLtAnswer(input, current.answer, { dictionary })}
            correctDisplay={current.answer}
            onNext={(v) => next(v !== "wrong", v === "correct")}
          />
        );
      case "form-choice":
        return (
          <div>
            <p className="mb-3 text-center text-sm text-foreground/70">Выбери форму</p>
            <ChoiceExercise
              exercise={current.exercise}
              onNext={next}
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
            onNext={(v) => next(v !== "wrong", v === "correct")}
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
            onNext={(v) => next(v !== "wrong", v === "correct")}
          />
        );
      case "grammar-cloze":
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
            onNext={(v) => next(v !== "wrong", v === "correct")}
          />
        );
      case "lesson-choice":
        return (
          <div>
            <p className="mb-3 text-center text-sm text-foreground/70">Из пройденного урока</p>
            <ChoiceExercise exercise={current.exercise} onNext={next} />
          </div>
        );
      case "lesson-assemble":
        return (
          <div>
            <p className="mb-3 text-center text-sm text-foreground/70">Из пройденного урока</p>
            <AssembleExercise exercise={current.exercise} onNext={next} />
          </div>
        );
      case "match":
        return (
          <div>
            <MatchGame pairs={current.pairs} onDone={() => next(true)} />
          </div>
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
          {state.phase === "ready" && (
            <span className="text-sm text-foreground/70">
              🔥 <span className="font-semibold text-foreground">{streak}</span> · рекорд {best}
            </span>
          )}
        </div>

        {state.phase === "ready" && (
          <p className="mt-2 text-xs text-foreground/50">
            Марафон по пройденным темам · верно {correctTotal} из {total}
          </p>
        )}

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю марафон…" />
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

        {state.phase === "ready" && !task && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="happy" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Пока не из чего собирать</p>
            <p className="mt-2 text-sm text-foreground/70">
              Здесь повторяется пройденное: вся лексика пройденных глав книги и те слова
              добавленных колод, которые доведены до «выучено». Пройди главу или доучи
              несколько слов — и возвращайся.
            </p>
          </div>
        )}

        <SessionBanners result={null} strictBlocked={strictBlocked} />

        {task && (
          <div
            key={`${step}:${attempt}`}
            ref={cardRef}
            className="card-enter mt-4 rounded-2xl bg-surface p-6 shadow-sm"
          >
            {renderTask(task)}
          </div>
        )}

        {/* интервалы повторений марафон не трогает — удержания и строгого режима тут нет */}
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
