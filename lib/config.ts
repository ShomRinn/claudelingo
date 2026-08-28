/** Модели и лимиты токенов — единственное место настройки. */
export const MODELS = {
  /** Генерация программ и уроков */
  generator: "claude-sonnet-5",
  /** Валидация литовской грамматики */
  validator: "claude-haiku-4-5-20251001",
} as const;

/** Озвучка: v3 — единственная модель ElevenLabs с официальным литовским. */
export const TTS_MODEL = "eleven_v3";

/** Второй голос для диалогов (Sarah) — собеседница George из env. */
export const TTS_VOICE_B = "EXAVITQu4vr4xnSDxMaL";

export const MAX_TOKENS = {
  analyze: 8000,
  lesson: 6000,
  validate: 2000,
  dialogue: 3000,
  /** импорт карточек из PDF/текста: до 200 пар */
  cardsImport: 8000,
} as const;
