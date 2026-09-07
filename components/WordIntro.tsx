"use client";

import { useEffect, useRef } from "react";
import InputTask from "./InputTask";
import LetterAssemble, { assembleTarget } from "./LetterAssemble";
import { checkLtAnswer } from "@/lib/typedReview";

type Props = {
  lemma: string;
  ru: string;
  /** пример «Lt sakinys. — Перевод.» — если у слова он есть */
  example?: string | null;
  audioUrl?: string | null;
  /** проигрывать сразу при появлении */
  autoPlay?: boolean;
  header: string;
  onNext: (wasCorrect: boolean) => void;
};

/**
 * Первая встреча со словом: слово показано целиком (написание, звучание,
 * пример) — спрашивать перевод того, чего ученик не видел, значит
 * заставлять угадывать. Но показ не заканчивается кнопкой «понятно»:
 * слово нужно тут же собрать по буквам (фразу — набрать), и ответ
 * проверяется, как в любом другом задании.
 */
export default function WordIntro({
  lemma,
  ru,
  example,
  audioUrl,
  autoPlay = true,
  header,
  onNext,
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const target = assembleTarget(lemma);

  function play() {
    if (!audioUrl) return;
    audioRef.current ??= new Audio(audioUrl);
    const audio = audioRef.current;
    audio.pause();
    audio.currentTime = 0;
    audio.play().catch(() => {
      // автоплей до первого взаимодействия заблокирован — есть кнопка
    });
  }

  useEffect(() => {
    if (autoPlay) play();
    return () => audioRef.current?.pause();
    // карточка монтируется один раз (key на родителе)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sample = (
    <div className="mt-3">
      <div className="flex items-center justify-center gap-3">
        <p className="font-heading text-4xl font-semibold">{target}</p>
        {audioUrl && (
          <button
            type="button"
            onClick={play}
            aria-label="Озвучить"
            title="Озвучить"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-foreground/5 text-base transition-colors hover:bg-foreground/10"
          >
            <span aria-hidden>🔊</span>
          </button>
        )}
      </div>
      {example && (
        <p className="mx-auto mt-3 max-w-md rounded-xl bg-foreground/5 px-4 py-2 text-left text-sm text-foreground/80">
          {example}
        </p>
      )}
    </div>
  );

  // у фразы плитка пробела невидима — её набирают с клавиатуры
  if (target.includes(" ") || target.length < 2) {
    return (
      <InputTask
        header={header}
        prompt={
          <div>
            {sample}
            <p className="mt-3 font-heading text-2xl font-semibold">{ru}</p>
          </div>
        }
        placeholder="повтори слово…"
        audioUrl={audioUrl}
        autoPlay={false}
        check={(input) => checkLtAnswer(input, lemma)}
        correctDisplay={target}
        onNext={(verdict) => onNext(verdict === "correct")}
      />
    );
  }

  return (
    <LetterAssemble lemma={lemma} ru={ru} header={header} sample={sample} onNext={onNext} />
  );
}
