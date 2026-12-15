import { loadSettings } from "./clientSettings";

/**
 * Звук верного ответа: короткий синтезированный сигнал (public/sounds).
 * Играем через HTMLAudioElement, а не WebAudio:
 * iOS глушит WebAudio при включённом беззвучном переключателе, а
 * media-воспроизведение (как у озвучки слов) работает всегда.
 */

const SUCCESS_SOUNDS = ["success.mp3"];

const players = new Map<string, HTMLAudioElement>();

function playerFor(file: string): HTMLAudioElement {
  let audio = players.get(file);
  if (!audio) {
    audio = new Audio(`/sounds/${file}`);
    audio.preload = "auto";
    audio.volume = 0.6;
    players.set(file, audio);
  }
  return audio;
}

/** Прогрев: буферизуем все варианты заранее, чтобы играть без лага. */
export function preloadSuccessSound() {
  try {
    if (typeof Audio === "undefined" || !loadSettings().successSound) return;
    for (const file of SUCCESS_SOUNDS) playerFor(file).load();
  } catch {
    // аудио недоступно — просто без звука
  }
}

/** Сигнал верного ответа — и для предпрослушки в настройках. */
export function playSample() {
  try {
    if (typeof Audio === "undefined") return;
    const file = SUCCESS_SOUNDS[Math.floor(Math.random() * SUCCESS_SOUNDS.length)];
    const audio = playerFor(file);
    // повторный зачёт перезапускает с начала, а не наслаивает
    audio.pause();
    audio.currentTime = 0;
    void audio.play().catch(() => {
      // автоплей-политика до первого жеста — молчим
    });
  } catch {
    // аудио недоступно — просто без звука
  }
}

/** Звук верного ответа согласно настройкам. */
export function playCorrectSound() {
  if (!loadSettings().successSound) return;
  playSample();
}
