/**
 * «Только после верного ответа»: общий переключатель для тренировки дня
 * и практики урока. Хранится в localStorage, включён — неверный ответ
 * не пускает к следующему заданию.
 */
const KEY = "strict-mode-v1";

export function loadStrictMode(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function saveStrictMode(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // некритично
  }
}
