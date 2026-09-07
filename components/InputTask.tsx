"use client";

import { useEffect, useRef, useState } from "react";
import WhyButton from "./WhyButton";
import { diffLetters, type TypedVerdict } from "@/lib/answer";
import { playCorrectSound } from "@/lib/sound";

const VERDICT_TEXT: Record<TypedVerdict, { text: string; classes: string }> = {
  correct: { text: "Точно!", classes: "text-success" },
  typo: { text: "Почти верно — опечатка", classes: "text-accent" },
  "diacritic-warning": { text: "Засчитано, но следи за диакритикой", classes: "text-accent" },
  wrong: { text: "Неверно", classes: "text-danger" },
};

type Props = {
  /** маленькая подпись типа задания */
  header: string;
  /** основной блок задания */
  prompt: React.ReactNode;
  /** префикс перед полем (основа слова для окончаний) */
  inputPrefix?: string;
  placeholder?: string;
  /** озвучка: кнопка повтора всегда, автоплей — по autoPlay */
  audioUrl?: string | null;
  /** проигрывать сразу при появлении (диктанту — обязательно) */
  autoPlay?: boolean;
  /** нет готовой озвучки — карточка сгенерирует её сама (/api/tts, кэш в БД) */
  audioWordId?: number;
  check: (input: string) => TypedVerdict;
  correctDisplay: string;
  /** «Почему так?» при неверном ответе */
  why?: { lemma: string; form: string; hint?: string };
  /** пояснение после неточного ответа (пример употребления и т.п.) */
  note?: React.ReactNode;
  onNext: (verdict: TypedVerdict) => void;
};

/** Универсальное задание с текстовым вводом и умной проверкой. */
export default function InputTask({
  header,
  prompt,
  inputPrefix,
  placeholder,
  audioUrl,
  autoPlay = true,
  audioWordId,
  check,
  correctDisplay,
  why,
  note,
  onNext,
}: Props) {
  const [input, setInput] = useState("");
  const [verdict, setVerdict] = useState<TypedVerdict | null>(null);
  const [audioState, setAudioState] = useState<"idle" | "loading" | "error">("idle");
  const inputRef = useRef<HTMLInputElement>(null);
  /** двойной Enter/клик на вердикте не должен дважды дёргать onNext */
  const advancedRef = useRef(false);
  /** один Audio-элемент: повторные клики не наслаивают звучание */
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioSrcRef = useRef<string | null>(audioUrl ?? null);
  const fetchingRef = useRef(false);

  function startPlayback() {
    if (!audioSrcRef.current) return;
    audioRef.current ??= new Audio(audioSrcRef.current);
    const audio = audioRef.current;
    // клик во время воспроизведения перезапускает с начала, а не дублирует
    audio.pause();
    audio.currentTime = 0;
    audio.play().catch(() => {
      // автоплей до первого клика заблокирован — есть кнопка повтора
    });
  }

  function playAudio() {
    if (audioSrcRef.current) {
      startPlayback();
      return;
    }
    if (!audioWordId || fetchingRef.current) return;
    fetchingRef.current = true;
    setAudioState("loading");
    void (async () => {
      try {
        const res = await fetch(`/api/tts?wordId=${audioWordId}`);
        if (!res.ok) throw new Error("tts failed");
        audioSrcRef.current = (await res.json()).url as string;
        setAudioState("idle");
        startPlayback();
      } catch {
        setAudioState("error");
      } finally {
        fetchingRef.current = false;
      }
    })();
  }

  useEffect(() => {
    inputRef.current?.focus();
    if (autoPlay) playAudio();
    return () => audioRef.current?.pause();
    // задание монтируется один раз (key на родителе)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function advance(v: TypedVerdict) {
    if (advancedRef.current) return;
    advancedRef.current = true;
    onNext(v);
  }

  function submit() {
    if (verdict !== null) {
      advance(verdict);
      return;
    }
    if (input.trim().length === 0) return;
    const v = check(input);
    setVerdict(v);
    if (v !== "wrong") playCorrectSound();
  }

  return (
    <div className="text-center">
      <p className="text-sm text-foreground/70">{header}</p>
      <div className="mt-4">{prompt}</div>
      {(audioUrl || audioWordId) && (
        <button
          type="button"
          onClick={playAudio}
          className="mt-3 rounded-xl bg-foreground/5 px-4 py-2 text-sm font-medium hover:bg-foreground/10"
        >
          {audioState === "loading"
            ? "⏳ Озвучиваю…"
            : audioState === "error"
              ? "↻ Не вышло — ещё раз"
              : "🔊 Ещё раз"}
        </button>
      )}
      <div className="mt-4 flex items-baseline justify-center gap-0">
        {inputPrefix && <span className="font-mono text-2xl">{inputPrefix}</span>}
        <input
          ref={inputRef}
          type="text"
          value={input}
          disabled={verdict !== null}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder={placeholder ?? "…"}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className={
            inputPrefix
              ? "w-28 rounded-lg border-b-2 border-accent bg-background px-2 py-1 text-left font-mono text-2xl outline-none"
              : "w-full rounded-lg border border-foreground/15 bg-background px-4 py-3 text-center outline-none focus:border-accent"
          }
        />
      </div>
      {verdict === null ? (
        <button
          type="button"
          disabled={input.trim().length === 0}
          onClick={submit}
          className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
        >
          Проверить
        </button>
      ) : (
        <div className={`mt-4 ${verdict === "wrong" ? "anim-shake" : "anim-pop"}`}>
          <p className={`font-medium ${VERDICT_TEXT[verdict].classes}`}>
            {VERDICT_TEXT[verdict].text}
          </p>
          {verdict !== "correct" && !inputPrefix && (
            <p className="mt-2 font-mono text-lg">
              {diffLetters(input, correctDisplay).map((op, i) => {
                if (op.type === "same") return <span key={i}>{op.char}</span>;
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
                  <span
                    key={i}
                    className="rounded bg-danger/15 px-0.5 text-danger/60 line-through"
                  >
                    {op.answer}
                  </span>
                );
              })}
            </p>
          )}
          <p className="mt-2 text-sm text-foreground/70">
            Правильно:{" "}
            <span className="font-medium text-foreground">{correctDisplay}</span>
          </p>
          {verdict !== "correct" && note}
          {verdict === "wrong" && why && (
            <WhyButton lemma={why.lemma} form={why.form} hint={why.hint} />
          )}
          <button
            type="button"
            onClick={() => advance(verdict)}
            className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
          >
            Дальше
          </button>
        </div>
      )}
    </div>
  );
}
