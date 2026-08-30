/** Модели и лимиты токенов — единственное место настройки. */
export const MODELS = {
  /** Генерация программ, историй, импорта карточек */
  generator: "claude-sonnet-5",
  /**
   * Уроки — самой сильной моделью. Перегенерацию запускать ЛОКАЛЬНО
   * (dev-сервер, OAuth-подписка): в проде это ушло бы на платный API.
   */
  lessonGenerator: "claude-fable-5",
  /** Валидация литовской грамматики */
  validator: "claude-haiku-4-5-20251001",
} as const;

/** Озвучка: v3 — единственная модель ElevenLabs с официальным литовским. */
export const TTS_MODEL = "eleven_v3";

/** Второй голос для диалогов (Sarah) — собеседница George из env. */
export const TTS_VOICE_B = "EXAVITQu4vr4xnSDxMaL";

export const MAX_TOKENS = {
  analyze: 8000,
  /** подробная теория с разделами, таблицами и мини-проверками */
  lesson: 16000,
  validate: 2000,
  dialogue: 3000,
  /** импорт карточек из PDF/текста: до 200 пар */
  cardsImport: 8000,
} as const;
