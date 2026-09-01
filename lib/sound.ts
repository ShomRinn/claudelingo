import { loadSettings } from "./clientSettings";

/**
 * Звук верного ответа: тихие «asmr»-варианты на WebAudio, без файлов.
 * Стиль выбирается в настройках (successSoundStyle), выключается
 * галочкой successSound. Все варианты нарочно тихие и короткие.
 */

export const SOUND_STYLES = [
  { id: "drop", label: "капля" },
  { id: "tap", label: "тап" },
  { id: "tick", label: "щелчок" },
] as const;

export type SoundStyle = (typeof SOUND_STYLES)[number]["id"];

let ctx: AudioContext | null = null;

function ensureCtx(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function master(c: AudioContext, volume: number): GainNode {
  const g = c.createGain();
  g.gain.value = volume;
  g.connect(c.destination);
  return g;
}

/** Капля воды: мягкий «бульк» с глайдом частоты вверх. */
function drop(c: AudioContext) {
  const out = master(c, 0.08);
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(330, t0);
  osc.frequency.exponentialRampToValueAtTime(570, t0 + 0.08);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(1, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
  osc.connect(g).connect(out);
  osc.start(t0);
  osc.stop(t0 + 0.22);
}

/** Деревянный тап: глухая маримбовая нота через низкий фильтр. */
function tap(c: AudioContext) {
  const out = master(c, 0.07);
  const t0 = c.currentTime;
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 1400;
  filter.connect(out);
  const note = (freq: number, peak: number, dur: number) => {
    const osc = c.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t0);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(filter);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };
  note(523.25, 1, 0.2); // основной «корпус»
  note(2093, 0.18, 0.06); // короткий деревянный призвук
}

/** Мягкий щелчок: шумовой тик + низкое тельце, как щелчок языком. */
function tick(c: AudioContext) {
  const out = master(c, 0.06);
  const t0 = c.currentTime;
  const noise = c.createBufferSource();
  const len = Math.floor(c.sampleRate * 0.05);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noise.buffer = buf;
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 1900;
  band.Q.value = 1.4;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.9, t0);
  ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.045);
  noise.connect(band).connect(ng).connect(out);
  noise.start(t0);
  const osc = c.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(240, t0);
  const og = c.createGain();
  og.gain.setValueAtTime(0, t0);
  og.gain.linearRampToValueAtTime(0.5, t0 + 0.004);
  og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
  osc.connect(og).connect(out);
  osc.start(t0);
  osc.stop(t0 + 0.11);
}

const PLAYERS: Record<SoundStyle, (c: AudioContext) => void> = {
  drop,
  tap,
  tick,
};

/** Проиграть конкретный стиль (для предпрослушки в настройках). */
export function playSample(style: SoundStyle) {
  try {
    PLAYERS[style](ensureCtx());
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
