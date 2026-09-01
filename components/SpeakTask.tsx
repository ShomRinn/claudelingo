"use client";

import { useEffect, useRef, useState } from "react";
import AudioButton from "./AudioButton";
import {
  pronunciationOk,
  startRecording,
  transcribe,
  type Recorder,
} from "@/lib/speech";
import { playCorrectSound } from "@/lib/sound";

type Props = {
  lemma: string;
  ru: string;
  wordId: number;
  /** ok=null — техника подвела (нет микрофона/распознавания), не в счёт */
  onNext: (ok: boolean | null) => void;
};

type Phase =
  | { name: "idle" }
  | { name: "recording" }
  | { name: "processing" }
  | { name: "heard"; ok: boolean; transcript: string }
  | { name: "denied" };

const MAX_TRIES = 3;

/** Произнеси слово вслух: запись с микрофона + распознавание на сервере. */
export default function SpeakTask({ lemma, ru, wordId, onNext }: Props) {
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [tries, setTries] = useState(0);
  const recorderRef = useRef<Recorder | null>(null);

  useEffect(() => () => recorderRef.current?.cancel(), []);

  async function beginRecording() {
    try {
      recorderRef.current = await startRecording();
      setPhase({ name: "recording" });
    } catch {
      setPhase({ name: "denied" });
    }
  }

  async function finishRecording() {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorderRef.current = null;
    setPhase({ name: "processing" });
    const blob = await recorder.stop();
    const transcript = await transcribe(blob);
    if (transcript === null) {
      // распознавание недоступно — задание не в счёт
      setPhase({ name: "denied" });
      return;
    }
    const ok = pronunciationOk(transcript, lemma);
    if (ok) playCorrectSound();
    setTries((n) => n + 1);
    setPhase({ name: "heard", ok, transcript: transcript.trim() || "тишина" });
  }

  const heardWrong = phase.name === "heard" && !phase.ok;
  const outOfTries = heardWrong && tries >= MAX_TRIES;

  return (
    <div className="text-center">
      <p className="text-sm text-foreground/70">Произнеси вслух по-литовски</p>
      <p className="mt-3 font-heading text-4xl font-semibold">{lemma}</p>
      <p className="mt-1 text-sm text-foreground/70">{ru}</p>
      <div className="mt-2 flex justify-center">
        <AudioButton wordId={wordId} />
      </div>

      {phase.name === "denied" ? (
        <>
          <p className="mt-4 text-sm text-foreground/70">
            Микрофон или распознавание недоступны — задание пропускается, счёт не меняется.
          </p>
          <button
            type="button"
            onClick={() => onNext(null)}
            className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
          >
            Дальше
          </button>
        </>
      ) : (
        <>
          {phase.name === "recording" ? (
            <button
              type="button"
              onClick={() => void finishRecording()}
              className="anim-pop mt-5 w-full rounded-xl bg-danger px-4 py-3 font-medium text-white"
            >
              ⏹ Готово — проверить
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void beginRecording()}
              disabled={phase.name === "processing"}
              className="mt-5 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-60"
            >
              {phase.name === "processing"
                ? "🎙 Распознаю…"
                : phase.name === "heard"
                  ? "🎤 Сказать ещё раз"
                  : "🎤 Говорить"}
            </button>
          )}

          {phase.name === "heard" && (
            <div className={`mt-4 ${phase.ok ? "anim-pop" : "anim-shake"}`}>
              <p className={`font-medium ${phase.ok ? "text-success" : "text-danger"}`}>
                {phase.ok ? "Точно!" : "Прозвучало не так"}
              </p>
              <p className="mt-1 text-sm text-foreground/70">
                услышал: <span className="font-medium">{phase.transcript}</span>
              </p>
            </div>
          )}

          {(phase.name === "heard" && phase.ok) || outOfTries ? (
            <button
              type="button"
              onClick={() => onNext(phase.name === "heard" && phase.ok)}
              className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
            >
              Дальше
            </button>
          ) : (
            heardWrong && (
              <p className="mt-2 text-xs text-foreground/50">
                попытка {tries} из {MAX_TRIES}
              </p>
            )
          )}
        </>
      )}
    </div>
  );
}
