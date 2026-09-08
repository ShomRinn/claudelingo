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
  /** сколько слов держим в работе: новые входят по мере выучивания */
  wordsInProgress: number;
  /** направление карточек ручного режима «Ввод» (шаг 60) */
  cardDirection: "mixed" | "lt_ru" | "ru_lt";
  /** голос озвучки фраз: george (основной) или sarah */
  ttsVoice: "george" | "sarah";
  /** тема оформления (шаг 61) */
  theme: "system" | "light" | "dark";
  /** звук жителя из Minecraft после верного ответа */
  successSound: boolean;
  /** язык интерфейса (переведены главные экраны) */
  uiLang: "ru" | "en";
};

const KEY = "claudelingo-settings-v1";

export const DEFAULT_SETTINGS: ClientSettings = {
  autoPlay: true,
  productionEffect: true,
  recallSeconds: 4,
  desiredRetention: 0.9,
  dailySize: 25,
  wordsInProgress: 8,
  cardDirection: "mixed",
  ttsVoice: "george",
  theme: "system",
  successSound: true,
  uiLang: "ru",
};

/** Санитизация значения из БД/localStorage: чужие ключи и типы — вон. */
export function mergeSettings(raw: unknown): ClientSettings {
  const out: ClientSettings = { ...DEFAULT_SETTINGS };
  if (typeof raw !== "object" || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.autoPlay === "boolean") out.autoPlay = r.autoPlay;
  if (typeof r.productionEffect === "boolean") out.productionEffect = r.productionEffect;
  if (typeof r.recallSeconds === "number" && r.recallSeconds >= 3 && r.recallSeconds <= 5) {
    out.recallSeconds = r.recallSeconds;
  }
  if (
    typeof r.desiredRetention === "number" &&
    r.desiredRetention >= 0.8 &&
    r.desiredRetention <= 0.95
  ) {
    out.desiredRetention = r.desiredRetention;
  }
  if (typeof r.dailySize === "number" && [15, 25, 40].includes(r.dailySize)) {
    out.dailySize = r.dailySize;
  }
  if (typeof r.wordsInProgress === "number" && r.wordsInProgress >= 7 && r.wordsInProgress <= 10) {
    out.wordsInProgress = r.wordsInProgress;
  }
  if (r.cardDirection === "mixed" || r.cardDirection === "lt_ru" || r.cardDirection === "ru_lt") {
    out.cardDirection = r.cardDirection;
  }
  if (r.ttsVoice === "george" || r.ttsVoice === "sarah") out.ttsVoice = r.ttsVoice;
  if (r.theme === "system" || r.theme === "light" || r.theme === "dark") out.theme = r.theme;
  if (typeof r.successSound === "boolean") out.successSound = r.successSound;
  if (r.uiLang === "ru" || r.uiLang === "en") out.uiLang = r.uiLang;
  return out;
}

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
