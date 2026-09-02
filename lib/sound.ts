import { loadSettings } from "./clientSettings";

/**
 * Звук верного ответа: житель из Minecraft, случайный вариант из
 * «accept» (yes) и «idle». Играем через HTMLAudioElement, а не WebAudio:
 * iOS глушит WebAudio при включённом беззвучном переключателе, а
 * media-воспроизведение (как у озвучки слов) работает всегда.
 */

const VILLAGER_SOUNDS = [
  "villager-yes1.mp3",
  "villager-yes2.mp3",
  "villager-yes3.mp3",
  "villager-idle1.mp3",
  "villager-idle2.mp3",
  "villager-idle3.mp3",
];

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
    for (const file of VILLAGER_SOUNDS) playerFor(file).load();
  } catch {
    // аудио недоступно — просто без звука
  }
}

/** Случайный житель — и для предпрослушки в настройках. */
export function playSample() {
  try {
    if (typeof Audio === "undefined") return;
    const file = VILLAGER_SOUNDS[Math.floor(Math.random() * VILLAGER_SOUNDS.length)];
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
