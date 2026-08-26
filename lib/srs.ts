import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from "ts-fsrs";

export type SrsRating = "again" | "hard" | "good" | "easy";
export type SrsState = "new" | "learning" | "review" | "relearning";

/** FSRS-состояние слова в терминах нашей БД (words.*). */
export type SrsCard = {
  state: SrsState;
  stability: number | null;
  difficulty: number | null;
  reps: number;
  lapses: number;
  learningSteps: number;
  dueAt: Date;
  lastReview: Date | null;
};

const RATING: Record<SrsRating, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

const STATE_TO_DB: Record<State, SrsState> = {
  [State.New]: "new",
  [State.Learning]: "learning",
  [State.Review]: "review",
  [State.Relearning]: "relearning",
};

const DB_TO_STATE: Record<SrsState, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
};

const DAY_MS = 24 * 60 * 60 * 1000;

function daysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / DAY_MS));
}

/** Новая карточка (слово только добавлено в словарь). */
export function newCard(now: Date): SrsCard {
  return toSrsCard(createEmptyCard(now));
}

function toSrsCard(card: Card): SrsCard {
  return {
    state: STATE_TO_DB[card.state],
    stability: card.stability || null,
    difficulty: card.difficulty || null,
    reps: card.reps,
    lapses: card.lapses,
    learningSteps: card.learning_steps,
    dueAt: new Date(card.due),
    lastReview: card.last_review ? new Date(card.last_review) : null,
  };
}

function toFsrsCard(card: SrsCard): Card {
  return {
    due: card.dueAt,
    stability: card.stability ?? 0,
    difficulty: card.difficulty ?? 0,
    elapsed_days: card.lastReview ? daysBetween(card.lastReview, card.dueAt) : 0,
    scheduled_days: card.lastReview ? daysBetween(card.lastReview, card.dueAt) : 0,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: DB_TO_STATE[card.state],
    last_review: card.lastReview ?? undefined,
  };
}

/**
 * Одно повторение: карточка + оценка → новое состояние и due.
 * desiredRetention — целевое удержание (ползунок в настройках, умолч. 0.9).
 * Фазз выключен: расписание детерминировано.
 */
export function rate(
  card: SrsCard,
  rating: SrsRating,
  now: Date,
  desiredRetention = 0.9,
): SrsCard {
  const scheduler = fsrs(
    generatorParameters({ request_retention: desiredRetention, enable_fuzz: false }),
  );
  const { card: next } = scheduler.next(toFsrsCard(card), now, RATING[rating]);
  return toSrsCard(next);
}

/** Интервал в миллисекундах от момента ответа до следующего показа. */
export function intervalMs(card: SrsCard, now: Date): number {
  return card.dueAt.getTime() - now.getTime();
}
