"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ChoiceExercise from "@/components/ChoiceExercise";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import { dialogueVoices, type DialogueContent } from "@/lib/dialogue";

type State =
  | { phase: "loading" }
  | { phase: "empty" }
  | { phase: "generating" }
  | { phase: "error"; message: string }
  | {
      phase: "ready";
      dialogue: DialogueContent;
      lineAudio: (string | null)[];
      validated: boolean;
    };

// клиенту неважно точное значение voiceId — только метка «B» для /api/tts
const VOICE_B_MARK = "B";

export default function ListeningPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [playingLine, setPlayingLine] = useState<number | null>(null);
  const [showText, setShowText] = useState(false);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const stopRef = useRef(false);

  const applyResponse = useCallback(
    (body: {
      dialogue: DialogueContent | null;
      lineAudio?: (string | null)[];
      validated?: boolean;
    }) => {
      if (!body.dialogue) {
        setState({ phase: "empty" });
        return;
      }
      setState({
        phase: "ready",
        dialogue: body.dialogue,
        lineAudio: body.lineAudio ?? [],
        validated: body.validated ?? false,
      });
      setPlayingLine(null);
      setShowText(false);
      setQuestionIndex(0);
      setCorrectCount(0);
      setFinished(false);
    },
    [],
  );

  const load = useCallback(async () => {
    const res = await fetch("/api/listening").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить аудирование." });
      return;
    }
    applyResponse(await res.json());
  }, [applyResponse]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function generate() {
    setState({ phase: "generating" });
    const res = await fetch("/api/listening", { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      const body = await res?.json().catch(() => null);
      setState({
        phase: "error",
        message: body?.error ?? "Не удалось сгенерировать диалог.",
      });
      return;
    }
    applyResponse(await res.json());
  }

  /** URL реплики: из кэша или на лету через /api/tts (голос по собеседнику). */
  async function lineUrl(index: number): Promise<string | null> {
    if (state.phase !== "ready") return null;
    const cached = state.lineAudio[index];
    if (cached) return cached;
    const line = state.dialogue.lines[index];
    const voices = dialogueVoices(state.dialogue.lines, VOICE_B_MARK);
    const voiceParam = voices.get(line.speaker) === VOICE_B_MARK ? "&voice=B" : "";
    const res = await fetch(
      `/api/tts?text=${encodeURIComponent(line.lt)}${voiceParam}`,
    ).catch(() => null);
    if (!res?.ok) return null;
    return (await res.json()).url as string;
  }

  function playFrom(start: number) {
    if (state.phase !== "ready") return;
    stopRef.current = false;
    void (async () => {
      for (let i = start; i < state.dialogue.lines.length; i++) {
        if (stopRef.current) break;
        setPlayingLine(i);
        const url = await lineUrl(i);
        if (stopRef.current) break;
        if (url) {
          await new Promise<void>((resolve) => {
            const audio = new Audio(url);
            audio.onended = () => resolve();
            audio.onerror = () => resolve();
            audio.play().catch(() => resolve());
          });
          await new Promise((r) => setTimeout(r, 350));
        }
      }
      setPlayingLine(null);
    })();
  }

  function stopPlayback() {
    stopRef.current = true;
    setPlayingLine(null);
  }

  useEffect(() => {
    return () => {
      stopRef.current = true;
    };
  }, []);

  const dialogue = state.phase === "ready" ? state.dialogue : null;
  const validated = state.phase === "ready" ? state.validated : true;
  const question = dialogue?.questions[questionIndex] ?? null;

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          {dialogue && !finished && (
            <span className="text-sm text-foreground/70">
              вопрос {Math.min(questionIndex + 1, dialogue.questions.length)} из{" "}
              {dialogue.questions.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">Материал: лексика пройденных глав.</p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Загружаю аудирование…" />
          </div>
        )}

        {state.phase === "generating" && (
          <div className="mt-6">
            <Spinner text="Сочиняю диалог из твоих слов и проверяю литовский… Это минута-другая." />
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
              Обновить
            </button>
          </div>
        )}

        {state.phase === "empty" && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Аудирование</p>
            <p className="mt-2 text-sm text-foreground/70">
              Я сочиню короткий диалог из слов пройденных глав, озвучу его двумя голосами
              и задам вопросы на понимание.
            </p>
            <button
              type="button"
              onClick={() => void generate()}
              className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Сгенерировать диалог
            </button>
          </div>
        )}

        {dialogue && (
          <div className="card-enter mt-4 rounded-2xl bg-surface p-8 shadow-sm">
            <p className="text-center text-sm text-foreground/70">Аудирование</p>
            <h1 className="mt-1 text-center font-heading text-2xl font-semibold">
              {dialogue.title}
            </h1>
            {!validated && (
              <p className="mt-2 text-center text-xs text-foreground/70">
                ⚠ проверка литовского не прошла полностью — возможны неточности
              </p>
            )}

            <div className="mt-5 flex items-center justify-center gap-3">
              {playingLine === null ? (
                <button
                  type="button"
                  onClick={() => playFrom(0)}
                  className="rounded-xl bg-accent px-5 py-3 font-medium text-accent-ink"
                >
                  ▶ Слушать диалог
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopPlayback}
                  className="rounded-xl bg-danger px-5 py-3 font-medium text-white"
                >
                  ⏹ Стоп
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowText((s) => !s)}
                className="rounded-xl bg-foreground/5 px-4 py-3 text-sm font-medium hover:bg-foreground/10"
              >
                {showText ? "Скрыть текст" : "Показать текст"}
              </button>
            </div>

            <div className="mt-5 space-y-2">
              {dialogue.lines.map((line, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => playFrom(i)}
                  className={`block w-full rounded-xl px-4 py-2 text-left transition-colors ${
                    playingLine === i ? "bg-accent/15" : "bg-foreground/5 hover:bg-foreground/10"
                  }`}
                >
                  <span className="text-xs font-medium text-foreground/70">
                    {line.speaker}
                    {playingLine === i && " · 🔊"}
                  </span>
                  {showText ? (
                    <span className="block text-sm">
                      {line.lt}{" "}
                      {finished && (
                        <span className="text-foreground/70">— {line.ru}</span>
                      )}
                    </span>
                  ) : (
                    <span className="block text-sm text-foreground/30">•••</span>
                  )}
                </button>
              ))}
            </div>

            {!finished && question && (
              <div className="mt-8 border-t border-foreground/10 pt-6">
                <ChoiceExercise
                  key={questionIndex}
                  exercise={question}
                  onNext={(wasCorrect) => {
                    if (wasCorrect) setCorrectCount((c) => c + 1);
                    if (questionIndex + 1 >= dialogue.questions.length) {
                      setFinished(true);
                      setShowText(true);
                    } else {
                      setQuestionIndex((i) => i + 1);
                    }
                  }}
                />
              </div>
            )}

            {finished && (
              <div className="relative mt-8 overflow-hidden border-t border-foreground/10 pt-6 text-center">
                {correctCount === dialogue.questions.length && <Confetti />}
                <div className="flex justify-center">
                  <Mascot
                    mood={correctCount === dialogue.questions.length ? "cheer" : "happy"}
                    size={90}
                  />
                </div>
                <p className="mt-2 font-heading text-xl font-semibold">
                  Понято {correctCount} из {dialogue.questions.length}
                </p>
                <button
                  type="button"
                  onClick={() => void generate()}
                  className="mt-5 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
                >
                  Новый диалог
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
