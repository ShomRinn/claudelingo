/**
 * Клиентские настройки (localStorage). До шага 60 (страница /settings и
 * таблица settings) живут здесь; дефолты работают и без localStorage.
 */
export type ClientSettings = {
  /** автоозвучка литовской стороны карточки (если аудио уже в кэше) */
  autoPlay: boolean;
  /** production effect: подсказка «произнеси вслух, потом печатай» */
  productionEffect: boolean;
};

const KEY = "claudelingo-settings-v1";

export const DEFAULT_SETTINGS: ClientSettings = {
  autoPlay: true,
  productionEffect: true,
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
