import { checkTyped } from "./answer";

/**
 * Запись с микрофона для shadowing: MediaRecorder → blob, распознавание
 * на сервере (/api/stt, ElevenLabs Scribe). Прогрессивная надстройка:
 * без микрофона/поддержки кнопки просто нет.
 */

export function recordingSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined"
  );
}

export type Recorder = {
  /** останавливает запись и отдаёт собранный блоб */
  stop: () => Promise<Blob>;
  /** бросить запись без результата (уход со страницы и т.п.) */
  cancel: () => void;
};

export const MAX_RECORD_MS = 8000;

/** Начинает запись; сама остановится через MAX_RECORD_MS. */
export async function startRecording(): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  let settle: ((blob: Blob) => void) | null = null;
  const blobPromise = new Promise<Blob>((resolve) => {
    settle = resolve;
  });
  recorder.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    settle?.(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
  };

  const autoStop = setTimeout(() => {
    if (recorder.state === "recording") recorder.stop();
  }, MAX_RECORD_MS);

  recorder.start();
  return {
    stop: () => {
      clearTimeout(autoStop);
      if (recorder.state === "recording") recorder.stop();
      return blobPromise;
    },
    cancel: () => {
      clearTimeout(autoStop);
      recorder.ondataavailable = null;
      if (recorder.state === "recording") recorder.stop();
    },
  };
}

/**
 * Мягкая оценка произношения (шаг 56): распознанное слово сверяется с
 * эталоном через умную проверку; опечатка распознавания и потерянная
 * диакритика — зачёт (микрофон и STT не идеальны).
 */
export function pronunciationOk(transcript: string, lemma: string): boolean {
  // сравниваем по словам: STT может добавить служебный мусор вокруг
  const said = transcript.trim().toLowerCase();
  const target = lemma.split("/")[0].trim().toLowerCase();
  if (said.includes(target)) return true;
  // мягкий порог: опечатка распознавания или диакритика — зачёт
  return said.split(/\s+/).some((word) => checkTyped(word, target) !== "wrong");
}

/** Блоб → транскрипт через /api/stt; null при любой ошибке. */
export async function transcribe(blob: Blob): Promise<string | null> {
  const form = new FormData();
  form.append("file", blob, "speech.webm");
  const res = await fetch("/api/stt", { method: "POST", body: form }).catch(() => null);
  if (!res?.ok) return null;
  const body = await res.json().catch(() => null);
  return typeof body?.transcript === "string" ? body.transcript : null;
}
