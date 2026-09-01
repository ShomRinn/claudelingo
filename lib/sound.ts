import { loadSettings } from "./clientSettings";

/**
 * Звук верного ответа: житель из Minecraft. На каждый зачтённый ответ
 * случайно выбирается один из вариантов «accept» (yes) и «idle» (hmm).
 * Файлы в public/sounds, проигрываются через WebAudio с кэшем
 * декодированных буферов; выключается настройкой successSound.
 */

const VILLAGER_SOUNDS = [
  "villager-yes1.mp3",
  "villager-yes2.mp3",
  "villager-yes3.mp3",
  "villager-idle1.mp3",
  "villager-idle2.mp3",
  "villager-idle3.mp3",
];

let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer>>();

function ensureCtx(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function loadBuffer(file: string): Promise<AudioBuffer> {
  const cached = buffers.get(file);
  if (cached) return cached;
  const promise = fetch(`/sounds/${file}`)
    .then((res) => {
      if (!res.ok) throw new Error(`sound ${file}: ${res.status}`);
      return res.arrayBuffer();
    })
    .then((data) => ensureCtx().decodeAudioData(data));
  promise.catch(() => buffers.delete(file)); // неудача не залипает в кэше
  buffers.set(file, promise);
  return promise;
}

/** Прогрев: декодируем все варианты заранее, чтобы играть без лага. */
export function preloadSuccessSound() {
  try {
    if (!loadSettings().successSound) return;
    for (const file of VILLAGER_SOUNDS) void loadBuffer(file).catch(() => {});
  } catch {
    // WebAudio недоступен
  }
}

/** Случайный житель — для предпрослушки в настройках тоже. */
export function playSample() {
  try {
    const c = ensureCtx();
    const file = VILLAGER_SOUNDS[Math.floor(Math.random() * VILLAGER_SOUNDS.length)];
    void loadBuffer(file)
      .then((buffer) => {
        const src = c.createBufferSource();
        src.buffer = buffer;
        const gain = c.createGain();
        gain.gain.value = 0.6;
        src.connect(gain).connect(c.destination);
        src.start();
      })
      .catch(() => {});
  } catch {
    // WebAudio недоступен — просто без звука
  }
}

/** Звук верного ответа согласно настройкам. */
export function playCorrectSound() {
  if (!loadSettings().successSound) return;
  playSample();
}
