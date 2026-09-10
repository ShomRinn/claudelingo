"use client";

import { useRef, useState } from "react";
import { loadSettings } from "@/lib/clientSettings";

type Props = {
  wordId?: number;
  /** озвучка произвольного текста (когда id слова неизвестен) */
  text?: string;
  className?: string;
};

/** Кнопка 🔊: спиннер во время загрузки, ↻ при ошибке (клик повторяет). */
export default function AudioButton({ wordId, text, className = "" }: Props) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const urlRef = useRef<string | null>(null);
  /** один Audio-элемент и синхронный замок: спам-клики не наслаивают звучание */
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const busyRef = useRef(false);
  /**
   * Для какого слова закэширована ссылка. Кнопка живёт дольше слова: в
   * списке и на карточках меняется только wordId, а сам компонент
   * переиспользуется — без этой сверки все слова звучали как первое.
   */
  const cachedFor = useRef<string | null>(null);

  async function play(e: React.MouseEvent) {
    e.stopPropagation();
    if (busyRef.current) return;
    busyRef.current = true;
    setState("loading");
    const key = wordId ? `w:${wordId}` : `t:${text ?? ""}`;
    if (cachedFor.current !== key) {
      urlRef.current = null;
      audioRef.current?.pause();
      audioRef.current = null;
      cachedFor.current = key;
    }
    try {
      if (!urlRef.current) {
        const voice = loadSettings().ttsVoice === "sarah" ? "&voice=B" : "";
        const qs = wordId
          ? `wordId=${wordId}`
          : `text=${encodeURIComponent(text ?? "")}${voice}`;
        const res = await fetch(`/api/tts?${qs}`);
        if (!res.ok) throw new Error("tts failed");
        urlRef.current = (await res.json()).url as string;
        audioRef.current = null;
      }
      audioRef.current ??= new Audio(urlRef.current);
      const audio = audioRef.current;
      audio.onerror = () => {
        urlRef.current = null;
        audioRef.current = null;
        setState("error");
      };
      // повторный клик перезапускает с начала, а не играет поверх
      audio.pause();
      audio.currentTime = 0;
      await audio.play();
      setState("idle");
    } catch {
      urlRef.current = null;
      audioRef.current = null;
      setState("error");
    } finally {
      busyRef.current = false;
    }
  }

  return (
    <button
      type="button"
      onClick={(e) => void play(e)}
      aria-label={state === "error" ? "Повторить озвучку" : "Озвучить"}
      title={state === "error" ? "Не удалось — повторить" : "Озвучить"}
      className={`flex h-11 w-11 items-center justify-center rounded-full bg-foreground/5 text-base transition-colors hover:bg-foreground/10 ${className}`}
    >
      {state === "loading" ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      ) : state === "error" ? (
        <span className="text-danger">↻</span>
      ) : (
        <span aria-hidden>🔊</span>
      )}
    </button>
  );
}
