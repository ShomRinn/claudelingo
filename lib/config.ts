/** Модели и лимиты токенов — единственное место настройки. */
export const MODELS = {
  /** Генерация программ, историй, импорта карточек */
  generator: "claude-sonnet-5",
  /** Валидация литовской грамматики */
  validator: "claude-haiku-4-5-20251001",
} as const;

/**
 * Модель уроков: Fable — только через OAuth-подписку (локальный dev-сервер),
 * где генерация бесплатна. В проде OAuth-токена нет, там платный API —
 * страхуемся Sonnet'ом, чтобы случайно открытая новая глава не стоила
 * как весь месяц Fable-вызовов.
 */
export function lessonGeneratorModel(): string {
  return process.env.CLAUDE_CODE_OAUTH_TOKEN ? "claude-fable-5" : "claude-sonnet-5";
}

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
