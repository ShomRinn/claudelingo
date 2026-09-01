"use client";

/**
 * Навигация по сессии заданий (тренировка дня, практика урока):
 * стрелки назад/вперёд, позиция, галочка «только после верного ответа»
 * и плашки повтора/строгого режима. Счёт и интервалы повторений всегда
 * фиксируются по первой попытке — повторы ни на что не влияют.
 */
export type FirstResult = "c" | "w" | null;

type Props = {
  viewIndex: number;
  frontier: number;
  strict: boolean;
  onStrictChange: (on: boolean) => void;
  onBack: () => void;
  onForward: () => void;
  /** результат первой попытки просматриваемого задания */
  result: FirstResult;
  /** строгий режим только что не пустил дальше */
  strictBlocked: boolean;
};

export default function SessionNav({
  viewIndex,
  frontier,
  strict,
  onStrictChange,
  onBack,
  onForward,
  result,
  strictBlocked,
}: Props) {
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1">
          <button
            type="button"
            disabled={viewIndex === 0}
            onClick={onBack}
            aria-label="Предыдущее задание"
            className="rounded-lg bg-foreground/5 px-3 py-1.5 text-sm hover:bg-foreground/10 disabled:opacity-30"
          >
            ‹
          </button>
          <button
            type="button"
            disabled={viewIndex >= frontier}
            onClick={onForward}
            aria-label="Следующее задание"
            className="rounded-lg bg-foreground/5 px-3 py-1.5 text-sm hover:bg-foreground/10 disabled:opacity-30"
          >
            ›
          </button>
        </span>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground/70">
          <input
            type="checkbox"
            checked={strict}
            onChange={(e) => onStrictChange(e.target.checked)}
            className="h-4 w-4 accent-[var(--color-accent)]"
          />
          дальше только после верного ответа
        </label>
      </div>

      {result !== null && (
        <p className="mt-2 rounded-lg bg-foreground/5 px-3 py-2 text-xs text-foreground/70">
          Повтор задания · первый ответ:{" "}
          {result === "c" ? (
            <span className="font-medium text-success">верный ✓</span>
          ) : (
            <span className="font-medium text-danger">неверный ✗</span>
          )}{" "}
          — счёт и интервалы не изменятся.
        </p>
      )}
      {strictBlocked && (
        <p className="anim-shake mt-2 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-xs font-medium text-danger">
          Неверно — попробуй это задание ещё раз.
        </p>
      )}
    </div>
  );
}
