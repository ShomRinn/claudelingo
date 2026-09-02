"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import {
  pronunciationOk,
  recordingSupported,
  startRecording,
  transcribe,
  type Recorder,
} from "@/lib/speech";

type Word = { id: number; lemma: string; ru: string; audio_url: string | null };

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; words: Word[] };

type MicState =
  | { phase: "idle" }
  | { phase: "recording" }
  | { phase: "transcribing" }
  | { phase: "result"; transcript: string; ok: boolean }
  | { phase: "failed" };

export default function PronouncePage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [mic, setMic] = useState<MicState>({ phase: "idle" });
  const [counts, setCounts] = useState({ ok: 0, missed: 0 });
  const [canRecord, setCanRecord] = useState(false);
  const recorderRef = useRef<Recorder | null>(null);

  useEffect(() => {
    // фича-детект микрофона — только на клиенте
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanRecord(recordingSupported());
  }, []);

  const load = useCallback(async () => {
    const res = await fetch("/api/vocab").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить слова." });
      return;
    }
    const body = await res.json();
    const withAudio = (body.words as (Word & { audio_url: string | null })[])
      .filter((w) => w.audio_url)
      .sort(() => Math.random() - 0.5)
      .slice(0, 8);
    setState({ phase: "ready", words: withAudio });
    setIndex(0);
    setCounts({ ok: 0, missed: 0 });
    setMic({ phase: "idle" });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const words = state.phase === "ready" ? state.words : [];
  const word = index < words.length ? words[index] : null;
  const done = state.phase === "ready" && words.length > 0 && index >= words.length;

  // эталон произношения — автоплей при появлении слова
  useEffect(() => {
    if (!word?.audio_url) return;
    new Audio(word.audio_url).play().catch(() => {
      // автоплей до первого клика заблокирован — есть кнопка
    });
    return () => {
      recorderRef.current?.cancel();
      recorderRef.current = null;
    };
  }, [word]);

  async function toggleMic() {
    if (!word) return;
    if (mic.phase === "recording") {
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (!recorder) return;
      setMic({ phase: "transcribing" });
      const blob = await recorder.stop();
      const transcript = await transcribe(blob);
      if (transcript === null) {
        setMic({ phase: "failed" }); // fallback: самооценка ниже
        return;
      }
      setMic({ phase: "result", transcript, ok: pronunciationOk(transcript, word.lemma) });
      return;
    }
    try {
      recorderRef.current = await startRecording();
      setMic({ phase: "recording" });
    } catch {
      setMic({ phase: "failed" });
    }
  }

  function next(ok: boolean) {
    setCounts((c) => (ok ? { ...c, ok: c.ok + 1 } : { ...c, missed: c.missed + 1 }));
    setIndex((i) => i + 1);
    setMic({ phase: "idle" });
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          {words.length > 0 && !done && (
            <span className="text-sm text-foreground/70">
              {index + 1} из {words.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">
          Экспериментально: произношение сверяется распознаванием речи; без микрофона —
          самооценка.
        </p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю слова с озвучкой…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && words.length === 0 && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Нет слов с озвучкой</p>
            <p className="mt-2 text-sm text-foreground/70">
              Озвучка появляется после уроков — открой пару глав и возвращайся.
            </p>
          </div>
        )}

        {done && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            {counts.missed === 0 && <Confetti />}
            <div className="flex justify-center">
              <Mascot mood={counts.missed === 0 ? "cheer" : "happy"} size={110} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-center">
              <div>
                <dt className="text-sm text-foreground/70">получилось</dt>
                <dd className="font-heading text-2xl font-semibold text-success">{counts.ok}</dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/70">ещё разок</dt>
                <dd className="font-heading text-2xl font-semibold text-accent">
                  {counts.missed}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => {
                setState({ phase: "loading" });
                started.current = false;
                void load();
              }}
              className="mt-8 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Ещё раз
            </button>
          </div>
        )}

        {word && (
          <div key={word.id} className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm">
            <p className="text-sm text-foreground/70">Слушай и повторяй вслух</p>
            <p className="mt-4 font-heading text-4xl font-semibold">{word.lemma}</p>
            <p className="mt-1 text-foreground/70">{word.ru}</p>

            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => word.audio_url && new Audio(word.audio_url).play().catch(() => null)}
                className="rounded-xl bg-foreground/5 px-4 py-3 text-sm font-medium hover:bg-foreground/10"
              >
                🔊 Эталон
              </button>
              {canRecord && mic.phase !== "failed" && (
                <button
                  type="button"
                  onClick={() => void toggleMic()}
                  disabled={mic.phase === "transcribing"}
                  className={`rounded-xl px-4 py-3 text-sm font-medium transition-colors disabled:opacity-40 ${
                    mic.phase === "recording"
                      ? "animate-pulse bg-danger text-white"
                      : "bg-accent text-accent-ink"
                  }`}
                >
                  {mic.phase === "recording" ? "⏹ Стоп" : "🎙 Проверить произношение"}
                </button>
              )}
            </div>

            {mic.phase === "transcribing" && (
              <div className="mt-4">
                <Spinner text="Распознаю…" />
              </div>
            )}

            {mic.phase === "result" && (
              <div className="mt-4 rounded-xl bg-foreground/5 p-4">
                <p className={`font-medium ${mic.ok ? "text-success" : "text-danger"}`}>
                  {mic.ok ? "Отлично звучит!" : "Расслышал иначе — попробуй ещё"}
                </p>
                <p className="mt-1 text-sm text-foreground/70">
                  Услышал: «{mic.transcript}»
                </p>
                <button
                  type="button"
                  onClick={() => next(mic.ok)}
                  className="mt-3 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
                >
                  Дальше
                </button>
              </div>
            )}

            {(!canRecord || mic.phase === "failed") && mic.phase !== "result" && (
              <div className="mt-5">
                <p className="text-sm text-foreground/70">
                  {mic.phase === "failed"
                    ? "Распознавание не сработало — оцени на слух."
                    : "Микрофон недоступен — оцени себя сам."}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => next(true)}
                    className="rounded-xl border border-success bg-surface px-4 py-3 font-medium text-success"
                  >
                    ✓ Получилось
                  </button>
                  <button
                    type="button"
                    onClick={() => next(false)}
                    className="rounded-xl border border-danger bg-surface px-4 py-3 font-medium text-danger"
                  >
                    ✗ Не очень
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
