/**
 * Дизайн-токены приложения. Единственный источник цветов —
 * значения продублированы как CSS-переменные в app/globals.css;
 * компоненты используют Tailwind-классы (bg-surface, text-accent, …),
 * а этот модуль — для мест, где нужен цвет в JS/TS (canvas, графики, meta).
 */
export const colors = {
  /** Фон страницы */
  background: "#EDF0F3",
  /** Поверхность карточек */
  surface: "#FFFFFF",
  /** Основной текст */
  text: "#1E2A32",
  /** Акцент — янтарь (нить программы, прогресс) */
  accent: "#DFA31F",
  /** Верный ответ */
  green: "#3E7C59",
  /** Неверный ответ */
  red: "#B4483E",
} as const;

export const fonts = {
  /** Заголовки и литовские слова */
  heading: "var(--font-bitter)",
  /** Основной текст */
  body: "var(--font-inter)",
} as const;

export type ColorToken = keyof typeof colors;
