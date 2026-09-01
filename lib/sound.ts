import { loadSettings } from "./clientSettings";

/**
 * Фирменный сигнал верного ответа: мягкое двухнотное «дзынь» (E5 → B5
 * с октавным бликом) на WebAudio — без аудиофайлов и загрузок.
 * Выключается настройкой successSound.
 */
let ctx: AudioContext | null = null;

export function playCorrectSound() {
  if (!loadSettings().successSound) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
    const note = (freq: number, start: number, dur: number, peak: number) => {
      const osc = ctx!.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const gain = ctx!.createGain();
      gain.gain.setValueAtTime(0, t0 + start);
      gain.gain.linearRampToValueAtTime(peak, t0 + start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
      osc.connect(gain).connect(master);
      osc.start(t0 + start);
      osc.stop(t0 + start + dur + 0.02);
    };
    note(659.25, 0, 0.28, 1); // E5
    note(987.77, 0.085, 0.32, 0.9); // B5
    note(1975.53, 0.085, 0.18, 0.22); // октавный блик поверх B5
  } catch {
    // WebAudio недоступен — просто без звука
  }
}
