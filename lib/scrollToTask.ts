/**
 * Показать начало задания при переходе к следующему. Без этого на
 * телефоне страница остаётся прокрученной к кнопке, и следующее задание
 * (особенно того же вида) выглядит как «ничего не произошло».
 */
export function scrollToTask(el: HTMLElement | null) {
  if (typeof window === "undefined") return;
  const top = el ? el.getBoundingClientRect().top + window.scrollY - 12 : 0;
  if (Math.abs(window.scrollY - top) < 4) return;
  try {
    window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
  } catch {
    window.scrollTo(0, Math.max(0, top));
  }
}
