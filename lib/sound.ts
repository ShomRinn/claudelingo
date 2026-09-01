import { loadSettings, type SuccessSoundStyle } from "./clientSettings";

/**
 * Звук верного ответа: короткие сэмплы из CC0-паков Kenney
 * (public/sounds, детали в README там же). Проигрываются через WebAudio
 * с кэшем декодированных буферов — без задержек и наслоений.
 * Стиль выбирается в настройках, выключается галочкой successSound.
 */

export const SOUND_STYLES: { id: SuccessSoundStyle; label: string; file: string }[] = [
  { id: "xp", label: "опыт", file: "xp.mp3" },
  { id: "pep", label: "блип", file: "pep.mp3" },
  { id: "glass", label: "стекло", file: "glass.mp3" },
  { id: "done", label: "готово", file: "done.mp3" },
  { id: "drop", label: "капля", file: "drop.mp3" },
  { id: "pluck", label: "струна", file: "pluck.mp3" },
];

let ctx: AudioContext | null = null;
const buffers = new Map<SuccessSoundStyle, Promise<AudioBuffer>>();

function ensureCtx(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function loadBuffer(style: SuccessSoundStyle): Promise<AudioBuffer> {
  const cached = buffers.get(style);
  if (cached) return cached;
  const file = SOUND_STYLES.find((s) => s.id === style)?.file ?? "xp.mp3";
  const promise = fetch(`/sounds/${file}`)
    .then((res) => {
      if (!res.ok) throw new Error(`sound ${file}: ${res.status}`);
      return res.arrayBuffer();
    })
    .then((data) => ensureCtx().decodeAudioData(data));
  promise.catch(() => buffers.delete(style)); // неудача не залипает в кэше
  buffers.set(style, promise);
  return promise;
}

/** Прогрев: декодируем выбранный сэмпл заранее, чтобы играть без лага. */
export function preloadSuccessSound() {
  try {
    const settings = loadSettings();
    if (settings.successSound) void loadBuffer(settings.successSoundStyle).catch(() => {});
  } catch {
    // WebAudio недоступен
  }
}

/** Проиграть конкретный стиль (и для предпрослушки в настройках). */
export function playSample(style: SuccessSoundStyle) {
  try {
    const c = ensureCtx();
    void loadBuffer(style)
      .then((buffer) => {
        const src = c.createBufferSource();
        src.buffer = buffer;
        const gain = c.createGain();
        gain.gain.value = 0.5;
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
  const settings = loadSettings();
  if (!settings.successSound) return;
  playSample(settings.successSoundStyle);
}
