/** Модели и лимиты токенов — единственное место настройки. */
export const MODELS = {
  /** Генерация программ и уроков */
  generator: "claude-sonnet-5",
  /** Валидация литовской грамматики */
  validator: "claude-haiku-4-5-20251001",
} as const;

export const MAX_TOKENS = {
  analyze: 8000,
  lesson: 6000,
  validate: 2000,
} as const;
