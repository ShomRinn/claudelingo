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

/**
 * Градуированное повторение (шаг 50, Pimsleur): новое слово сначала
 * ПОКАЗЫВАЮТ (перевод, звучание, пример) — тестировать слово, которого
 * ученик ни разу не видел, значит заставлять угадывать, — а дальше оно
 * всплывает в той же сессии с нарастающими зазорами, каждый раз другим
 * режимом: знакомство → выбор перевода → ввод → диктант.
 * В FSRS уходит только последний показ.
 */
export const GRADUATION_MODES = ["intro", "choice", "typed", "dictation"] as const;
export type GraduationMode = (typeof GRADUATION_MODES)[number];

/** Зазоры между показами одного слова, в позициях очереди. */
export const GRADUATION_GAPS = [2, 6, 12, 15] as const;

/** Сколько показов занимает одно новое слово (для бюджета сессии). */
export const SHOWS_PER_NEW_WORD = GRADUATION_MODES.length;

/** Порция новых слов за сессию (шаг 51): больше — перегруз. */
export const NEW_WORDS_PER_SESSION = 15;

export type ShowItem<T extends { id: number }> = {
  /** уникальный id ПОКАЗА (слово может показываться трижды) */
  id: number;
  word: T;
  /** null — обычная карточка повторения (режим выбирает страница) */
  mode: GraduationMode | null;
  stage: number | null;
  /** после этого показа ответ уходит в FSRS */
  final: boolean;
};

/** Через сколько позиций после предыдущего слова начинается следующее. */
export const NEW_WORD_STAGGER = 2;

/**
 * Очередь показов: повторяемые слова — по одному финальному показу,
 * новые — серия градуированных показов с нарастающими зазорами.
 * id показа = word.id * 10 + номер показа (0 — обычный).
 *
 * Показы раскладываются по позициям-слотам, а свободные слоты
 * заполняются повторами. Раньше показы вставлялись в список повторов, и
 * когда повторов не было (свежая колода, учёба по одной теме), зазоры
 * схлопывались: все четыре показа первого слова шли подряд — «нажимаю
 * дальше, а слово не меняется». Со слотами показы разных новых слов
 * чередуются даже в пустой очереди.
 */
export function buildGraduatedQueue<T extends { id: number }>(
  reviews: T[],
  freshWords: T[],
  gaps: readonly number[] = GRADUATION_GAPS,
  maxFresh: number = NEW_WORDS_PER_SESSION,
): ShowItem<T>[] {
  const slots = new Map<number, ShowItem<T>>();
  freshWords.slice(0, maxFresh).forEach((word, wordIndex) => {
    let position = wordIndex * NEW_WORD_STAGGER;
    GRADUATION_MODES.forEach((mode, stage) => {
      while (slots.has(position)) position++;
      slots.set(position, {
        id: word.id * 10 + 1 + stage,
        word,
        mode,
        stage,
        final: stage === GRADUATION_MODES.length - 1,
      });
      position = position + 1 + (gaps[stage] ?? gaps[gaps.length - 1]);
    });
  });

  const pending = reviews.map((word): ShowItem<T> => ({
    id: word.id * 10,
    word,
    mode: null,
    stage: null,
    final: true,
  }));

  const queue: ShowItem<T>[] = [];
  const lastSlot = slots.size === 0 ? -1 : Math.max(...slots.keys());
  for (let position = 0; position <= lastSlot; position++) {
    const show = slots.get(position);
    if (show) queue.push(show);
    else if (pending.length > 0) queue.push(pending.shift()!);
  }
  // повторы, не поместившиеся между показами, идут следом
  return [...queue, ...pending];
}
