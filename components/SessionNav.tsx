"use client";

/**
 * Навигация по сессии заданий (тренировка дня, практика урока), тремя
 * блоками: плашки повтора/строгого стопа — над карточкой, стрелки
 * назад/вперёд — под карточкой, галочка «только после верного ответа» —
 * в блоке настроек. Счёт и интервалы повторений всегда фиксируются по
 * первой попытке — повторы ни на что не влияют.
 */
export type FirstResult = "c" | "w" | null;

export type StrictBlock = "wrong" | "close" | false;

export function SessionBanners({
  result,
  strictBlocked,
}: {
  /** результат первой попытки просматриваемого задания (повтор) */
  result: FirstResult;
  /** строгий режим только что не пустил дальше: неверно или «почти» */
  strictBlocked: StrictBlock;
}) {
  if (result === null && !strictBlocked) return null;
  return (
    <div className="mt-3">
      {result !== null && (
        <p className="rounded-lg bg-foreground/5 px-3 py-2 text-xs text-foreground/70">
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
          {strictBlocked === "close"
            ? "Почти верно — теперь напиши точно, без опечаток."
            : "Неверно — попробуй это задание ещё раз."}
        </p>
      )}
    </div>
  );
}

export function SessionArrows({
  viewIndex,
  frontier,
  onBack,
  onForward,
}: {
  viewIndex: number;
  frontier: number;
  onBack: () => void;
  onForward: () => void;
}) {
  return (
    <span className="flex items-center gap-1">
      <button
        type="button"
        disabled={viewIndex === 0}
        onClick={onBack}
        aria-label="Предыдущее задание"
        className="rounded-lg bg-foreground/5 px-3.5 py-2 text-sm hover:bg-foreground/10 disabled:opacity-30"
      >
        ‹
      </button>
      <button
        type="button"
        disabled={viewIndex >= frontier}
        onClick={onForward}
        aria-label="Следующее задание"
        className="rounded-lg bg-foreground/5 px-3.5 py-2 text-sm hover:bg-foreground/10 disabled:opacity-30"
      >
        ›
      </button>
      <span className="ml-2 text-xs text-foreground/50">к прошлым заданиям</span>
    </span>
  );
}

export function StrictToggle({
  strict,
  onChange,
}: {
  strict: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span className="text-foreground/70">Дальше только после верного ответа</span>
      <input
        type="checkbox"
        checked={strict}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[var(--color-accent)]"
      />
    </label>
  );
}
