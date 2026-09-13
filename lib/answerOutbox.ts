/**
 * Очередь отправки ответов.
 *
 * Раньше экран ждал сервер после каждого ответа: на мобильной сети это
 * выглядело как «загрузка» посреди урока, а при сбое сессия падала в
 * ошибку и ответ терялся — слово приходилось отвечать заново. Теперь ответ
 * сперва кладётся в localStorage, экран сразу идёт дальше, а очередь
 * доставляет его в фоне, с повторами и паузами, пока сервер не подтвердит.
 *
 * Каждый ответ несёт clientId: если запрос дошёл, а подтверждение
 * потерялось, повтор придёт с тем же id, и сервер не засчитает его дважды.
 */

export const OUTBOX_KEY = "answer-outbox-v1";
/** старше недели — не доставлять: слово уже давно ушло в другое состояние */
export const OUTBOX_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type OutboxEntry = {
  id: string;
  url: string;
  body: Record<string, unknown>;
  tries: number;
  nextAt: number;
  createdAt: number;
};

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function readOutbox(store: Storage | null = storage()): OutboxEntry[] {
  if (!store) return [];
  try {
    const raw = store.getItem(OUTBOX_KEY);
    const list = raw ? (JSON.parse(raw) as OutboxEntry[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeOutbox(list: OutboxEntry[], store: Storage | null = storage()) {
  try {
    store?.setItem(OUTBOX_KEY, JSON.stringify(list));
  } catch {
    // переполнение/приватный режим — ответ уйдёт хотя бы текущей попыткой
  }
}

export function newClientId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Пауза перед повтором: 1с, 2с, 4с … не больше минуты. */
export function backoffMs(tries: number): number {
  return Math.min(60_000, 1000 * 2 ** Math.max(0, tries - 1));
}

/**
 * Что делать с ответом сервера: доставлено (убрать), безнадёжно (убрать —
 * запрос битый, повтор не поможет) или повторить позже.
 */
export function classify(status: number | null): "done" | "drop" | "retry" {
  if (status === null) return "retry"; // сеть: не знаем, дошло ли — повтор безопасен
  if (status >= 200 && status < 300) return "done";
  if (status === 408 || status === 429) return "retry";
  if (status >= 400 && status < 500) return "drop";
  return "retry";
}

let flushing: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * Поставить ответ в очередь и сразу попробовать отправить. Возвращает
 * clientId, под которым ответ уйдёт на сервер.
 */
export function enqueueAnswer(
  url: string,
  body: Record<string, unknown>,
): string {
  const id = newClientId();
  const now = Date.now();
  const entry: OutboxEntry = {
    id,
    url,
    body: { ...body, clientId: id },
    tries: 0,
    nextAt: now,
    createdAt: now,
  };
  writeOutbox([...readOutbox(), entry]);
  void flushOutbox();
  return id;
}

function schedule(delay: number) {
  if (typeof window === "undefined") return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flushOutbox();
  }, delay);
}

/**
 * Доставить очередь. Отправляет по порядку и на первой неудаче
 * останавливается: ответы по одному слову должны прийти в том же порядке,
 * в каком их дали. Параллельные вызовы сливаются в один проход.
 */
export function flushOutbox(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  now: () => number = Date.now,
): Promise<void> {
  if (flushing) return flushing;
  // проход без единого await (пустая очередь, всё на паузе) завершается
  // синхронно — сбрасывать признак нужно ПОСЛЕ присваивания, иначе он
  // залипает навсегда и следующие ответы уже никогда не уходят
  const run = (async () => {
    for (;;) {
      const list = readOutbox();
      const fresh = list.filter((e) => now() - e.createdAt < OUTBOX_MAX_AGE_MS);
      if (fresh.length !== list.length) writeOutbox(fresh);
      const head = fresh[0];
      if (!head) return;
      if (head.nextAt > now()) {
        schedule(head.nextAt - now());
        return;
      }
      let status: number | null = null;
      try {
        const res = await fetchImpl(head.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(head.body),
        });
        status = res.status;
      } catch {
        status = null;
      }
      const verdict = classify(status);
      const current = readOutbox();
      if (verdict === "retry") {
        const tries = head.tries + 1;
        writeOutbox(
          current.map((e) =>
            e.id === head.id
              ? { ...e, tries, nextAt: now() + backoffMs(tries) }
              : e,
          ),
        );
        schedule(backoffMs(tries));
        return;
      }
      writeOutbox(current.filter((e) => e.id !== head.id));
    }
  })();
  flushing = run;
  void run.finally(() => {
    if (flushing === run) flushing = null;
  });
  return run;
}

/** Сколько ответов ещё не доставлено. */
export function pendingAnswers(): number {
  return readOutbox().length;
}
