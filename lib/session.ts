import type { SrsRating } from "./srs";

/**
 * Очередь сессии повторений. Карточка с оценкой «Снова» не исчезает:
 * возвращается через REQUEUE_GAP позиций (или в конец короткой очереди)
 * и должна получить «Хорошо/Легко», прежде чем покинуть сессию.
 * Модуль чистый: все функции возвращают новую сессию.
 */
export const REQUEUE_GAP = 10;

export type Session<T extends { id: number }> = {
  queue: T[];
  /** id карточек, проваленных в сессии и ещё не отработанных */
  relearningIds: number[];
};

export function createSession<T extends { id: number }>(items: T[]): Session<T> {
  return { queue: [...items], relearningIds: [] };
}

export function currentItem<T extends { id: number }>(session: Session<T>): T | null {
  return session.queue[0] ?? null;
}

export function isDone<T extends { id: number }>(session: Session<T>): boolean {
  return session.queue.length === 0;
}

/** Сколько показов осталось (включая возвращённые карточки). */
export function remainingCount<T extends { id: number }>(session: Session<T>): number {
  return session.queue.length;
}

function requeue<T>(rest: T[], item: T): T[] {
  const position = Math.min(REQUEUE_GAP, rest.length);
  return [...rest.slice(0, position), item, ...rest.slice(position)];
}

/**
 * Ответ на текущую карточку.
 * - again: карточка возвращается в очередь (и помечена как relearning);
 * - hard на relearning-карточке: ещё не отработана — снова в очередь;
 * - good/easy: карточка покидает сессию (и снимается с relearning);
 * - hard на обычной карточке: покидает сессию.
 */
export function advanceSession<T extends { id: number }>(
  session: Session<T>,
  rating: SrsRating,
): Session<T> {
  const item = session.queue[0];
  if (!item) return session;
  const rest = session.queue.slice(1);
  const inRelearning = session.relearningIds.includes(item.id);

  if (rating === "again" || (rating === "hard" && inRelearning)) {
    return {
      queue: requeue(rest, item),
      relearningIds: inRelearning
        ? session.relearningIds
        : [...session.relearningIds, item.id],
    };
  }

  return {
    queue: rest,
    relearningIds: inRelearning
      ? session.relearningIds.filter((id) => id !== item.id)
      : session.relearningIds,
  };
}
