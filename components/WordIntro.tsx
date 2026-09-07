"use client";

import { useEffect, useRef } from "react";

type Props = {
  lemma: string;
  ru: string;
  /** пример «Lt sakinys. — Перевод.» — если у слова он есть */
  example?: string | null;
  audioUrl?: string | null;
  /** проигрывать сразу при появлении */
  autoPlay?: boolean;
  onNext: () => void;
};

/**
 * Знакомство с новым словом: его показывают целиком — написание,
 * перевод, звучание, пример — и только потом спрашивают. Ответа здесь
 * нет, поэтому и оценки нет: это предъявление, а не проверка.
 */
export default function WordIntro({
  lemma,
  ru,
  example,
  audioUrl,
  autoPlay = true,
  onNext,
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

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

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Enter") onNext();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext]);

  return (
    <div className="text-center">
      <p className="text-sm text-foreground/70">Знакомство · запомни слово</p>
      <div className="mt-5 flex items-center justify-center gap-3">
        <p className="font-heading text-4xl font-semibold">{lemma}</p>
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
      <p className="mt-3 text-xl text-foreground/80">{ru}</p>
      {example && (
        <p className="mx-auto mt-5 max-w-md rounded-xl bg-foreground/5 px-4 py-3 text-left text-sm text-foreground/80">
          {example}
        </p>
      )}
      <button
        type="button"
        onClick={onNext}
        className="mt-6 w-full rounded-xl bg-accent px-6 py-3 font-medium text-accent-ink"
      >
        Запомнил — дальше
      </button>
    </div>
  );
}
