"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import type { DictationItem } from "@/lib/dictation";
import { checkRecall, type RecallResult } from "@/lib/recall";
import { recordingSupported, startRecording, transcribe, type Recorder } from "@/lib/speech";
import { loadSettings } from "@/lib/clientSettings";

type Phrase = Extract<DictationItem, { kind: "phrase" }>;

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; items: Phrase[]; dictionary: string[] };

type AudioState =
  | { phase: "loading" }
  | { phase: "ready"; url: string }
  | { phase: "failed" };

type MicState =
  | { phase: "idle" }
  | { phase: "recording" }
  | { phase: "transcribing" }
  | { phase: "result"; transcript: string; match: RecallResult }
  | { phase: "failed" };

export default function ShadowingPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [index, setIndex] = useState(0);
  const [audio, setAudio] = useState<AudioState>({ phase: "loading" });
  const [mic, setMic] = useState<MicState>({ phase: "idle" });
  const [counts, setCounts] = useState({ ok: 0, missed: 0, skipped: 0 });
  const [canRecord, setCanRecord] = useState(false);
  const recorderRef = useRef<Recorder | null>(null);

  useEffect(() => {
    // фича-детект только на клиенте — SSR про микрофон не знает
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCanRecord(recordingSupported());
  }, []);

  const load = useCallback(async () => {
    const res = await fetch("/api/dictation?kind=phrases").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить фразы." });
      return;
    }
    const body = await res.json();
    setState({ phase: "ready", items: body.items, dictionary: body.dictionary });
    setIndex(0);
    setCounts({ ok: 0, missed: 0, skipped: 0 });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const items = state.phase === "ready" ? state.items : [];
  const item = index < items.length ? items[index] : null;
  const done = state.phase === "ready" && items.length > 0 && index >= items.length;

  // озвучка фразы: кэш или генерация; сбой — честный «пропустить»
  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    async function resolveAudio() {
      setAudio({ phase: "loading" });
      setMic({ phase: "idle" });
      let url = item!.audioUrl ?? null;
      if (!url) {
        const voice = loadSettings().ttsVoice === "sarah" ? "&voice=B" : "";
        const res = await fetch(
          `/api/tts?text=${encodeURIComponent(item!.lt)}${voice}`,
        ).catch(() => null);
        if (cancelled) return;
        if (!res?.ok) {
          setAudio({ phase: "failed" });
          return;
        }
        url = (await res.json()).url as string;
      }
      if (cancelled) return;
      setAudio({ phase: "ready", url });
      new Audio(url).play().catch(() => {
        // автоплей до первого взаимодействия заблокирован — есть «Ещё раз»
      });
    }
    void resolveAudio();
    return () => {
      cancelled = true;
      recorderRef.current?.cancel();
      recorderRef.current = null;
    };
  }, [item]);

  function replay() {
    if (audio.phase === "ready") {
      new Audio(audio.url).play().catch(() => null);
    }
  }

  async function toggleMic() {
    if (state.phase !== "ready" || !item) return;
    if (mic.phase === "recording") {
      const recorder = recorderRef.current;
      recorderRef.current = null;
      if (!recorder) return;
      setMic({ phase: "transcribing" });
      const blob = await recorder.stop();
      const transcript = await transcribe(blob);
      if (transcript === null) {
        setMic({ phase: "failed" });
        return;
      }
      setMic({
        phase: "result",
        transcript,
        match: checkRecall(transcript, item.lt, { dictionary: state.dictionary }),
      });
      return;
    }
    try {
      recorderRef.current = await startRecording();
      setMic({ phase: "recording" });
    } catch {
      setMic({ phase: "failed" });
    }
  }

  function assess(ok: boolean) {
    if (!item) return;
    setCounts((c) => (ok ? { ...c, ok: c.ok + 1 } : { ...c, missed: c.missed + 1 }));
    // облегчённое повторение — фиксируем и идём дальше, не дожидаясь сети
    void fetch("/api/shadow", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phrase: item.lt, ok }),
    }).catch(() => null);
    next();
  }

  function skip() {
    setCounts((c) => ({ ...c, skipped: c.skipped + 1 }));
    next();
  }

  function next() {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setIndex((i) => i + 1);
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
              {index + 1} из {items.length}
            </span>
          )}
        </div>
        <p className="mt-2 text-xs text-foreground/70">Материал: фразы пройденных глав.</p>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю фразы…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "ready" && items.length === 0 && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">Пока нечего повторять</p>
            <p className="mt-2 text-sm text-foreground/70">
              Фразы берутся из пройденных глав. Заверши первую главу — и возвращайся.
            </p>
          </div>
        )}

        {done && (
          <div className="relative mt-10 overflow-hidden rounded-2xl bg-surface p-10 text-center shadow-sm">
            <Confetti />
            <div className="flex justify-center">
              <Mascot mood={counts.missed === 0 ? "cheer" : "happy"} size={110} />
            </div>
            <p className="mt-2 font-heading text-3xl font-semibold text-success">
              Отличная тренировка!
            </p>
            <dl className="mt-6 grid grid-cols-3 gap-3 text-center">
              <div>
                <dt className="text-sm text-foreground/70">получилось</dt>
                <dd className="font-heading text-2xl font-semibold text-success">{counts.ok}</dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/70">не очень</dt>
                <dd className="font-heading text-2xl font-semibold text-accent">
                  {counts.missed}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-foreground/70">пропущено</dt>
                <dd className="font-heading text-2xl font-semibold text-foreground/70">
                  {counts.skipped}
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

        {item && (
          <div
            key={index}
            className="card-enter mt-4 rounded-2xl bg-surface p-8 text-center shadow-sm"
          >
            <p className="text-sm text-foreground/70">Повтори вслух за озвучкой</p>
            <p className="mt-5 font-heading text-2xl font-semibold">{item.lt}</p>
            <p className="mt-2 text-sm text-foreground/70">{item.ru}</p>

            {audio.phase === "loading" && (
              <div className="mt-6">
                <Spinner text="Готовлю озвучку…" />
              </div>
            )}

            {audio.phase === "failed" && (
              <div className="mt-6">
                <p className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger">
                  Озвучка сейчас недоступна — эту фразу пропускаем.
                </p>
                <button
                  type="button"
                  onClick={skip}
                  className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
                >
                  Следующая →
                </button>
              </div>
            )}

            {audio.phase === "ready" && (
              <>
                <div className="mt-6 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={replay}
                    className="rounded-xl bg-foreground/5 px-5 py-3 text-sm font-medium transition-colors hover:bg-foreground/10"
                  >
                    ▶ Ещё раз
                  </button>
                  {canRecord && (
                    <button
                      type="button"
                      onClick={() => void toggleMic()}
                      disabled={mic.phase === "transcribing"}
                      className={`rounded-xl px-5 py-3 text-sm font-medium transition-colors disabled:opacity-40 ${
                        mic.phase === "recording"
                          ? "animate-pulse bg-danger text-white"
                          : "bg-foreground/5 hover:bg-foreground/10"
                      }`}
                    >
                      {mic.phase === "recording" ? "⏹ Стоп" : "🎙 Проверить себя"}
                    </button>
                  )}
                </div>

                {mic.phase === "transcribing" && (
                  <div className="mt-4">
                    <Spinner text="Распознаю…" />
                  </div>
                )}
                {mic.phase === "failed" && (
                  <p className="mt-4 text-sm text-foreground/70">
                    Не удалось распознать — оцени на слух.
                  </p>
                )}
                {mic.phase === "result" && (
                  <div className="mt-4 rounded-xl bg-foreground/5 p-4">
                    <p
                      className={`text-sm font-medium ${
                        mic.match.verdict === "wrong" ? "text-danger" : "text-success"
                      }`}
                    >
                      {mic.match.verdict === "wrong"
                        ? "Расслышал иначе — попробуй ещё"
                        : "Похоже, получилось!"}
                    </p>
                    <p className="mt-2 flex flex-wrap justify-center gap-x-2 gap-y-1 font-mono">
                      {mic.match.words.map((w, i) => {
                        if (w.expected === null)
                          return (
                            <span key={i} className="text-danger/60 line-through">
                              {w.answer}
                            </span>
                          );
                        if (w.answer === null)
                          return (
                            <span key={i} className="text-accent">
                              {w.expected}
                            </span>
                          );
                        return (
                          <span
                            key={i}
                            className={w.verdict === "wrong" ? "text-danger" : undefined}
                          >
                            {w.answer}
                          </span>
                        );
                      })}
                    </p>
                  </div>
                )}

                <div className="mt-6 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => assess(true)}
                    className="rounded-xl border border-success bg-surface px-4 py-3 font-medium text-success"
                  >
                    ✓ Получилось
                  </button>
                  <button
                    type="button"
                    onClick={() => assess(false)}
                    className="rounded-xl border border-danger bg-surface px-4 py-3 font-medium text-danger"
                  >
                    ✗ Не получилось
                  </button>
                </div>
                <button
                  type="button"
                  onClick={skip}
                  className="mt-3 text-sm text-foreground/70 hover:text-foreground"
                >
                  Следующая без оценки →
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
