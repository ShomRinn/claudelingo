/**
 * Клиентские настройки (localStorage). До шага 60 (страница /settings и
 * таблица settings) живут здесь; дефолты работают и без localStorage.
 */
export type ClientSettings = {
  /** автоозвучка литовской стороны карточки (если аудио уже в кэше) */
  autoPlay: boolean;
  /** production effect: подсказка «произнеси вслух, потом печатай» */
  productionEffect: boolean;
  /** обратный диктант: сколько секунд фраза видна перед скрытием (3–5) */
  recallSeconds: number;
  /** целевое удержание FSRS, 0.80–0.95 (шаг 53) */
  desiredRetention: number;
  /** размер ежедневной сессии */
  dailySize: number;
};

const KEY = "claudelingo-settings-v1";

export const DEFAULT_SETTINGS: ClientSettings = {
  autoPlay: true,
  productionEffect: true,
  recallSeconds: 4,
  desiredRetention: 0.9,
  dailySize: 25,
};

export function loadSettings(): ClientSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // приватный режим и т.п. — работаем на дефолтах
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(settings: ClientSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // некритично
  }
}
