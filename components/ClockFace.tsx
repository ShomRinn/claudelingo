"use client";

import { useRef, useState } from "react";

/**
 * Часы со стрелками. Либо просто показывают время, либо дают его
 * поставить: тап по циферблату двигает ОДНУ выбранную стрелку (вторая не
 * шелохнётся), кнопки рядом — для точной подгонки. Минуты шагают по пять.
 *
 * Перетаскивания нет намеренно: на телефоне палец при тапе всегда чуть
 * смещается, из-за чего перетаскивание меняло не ту стрелку, а страница
 * переставала прокручиваться.
 */

type Props = {
  hours: number;
  minutes: number;
  /** есть onChange — часы интерактивные */
  onChange?: (hours: number, minutes: number) => void;
  /** ответ уже проверен — больше не трогаем */
  disabled?: boolean;
  size?: number;
  /** цифрами под циферблатом — видно, что получилось */
  showDigits?: boolean;
};

const MINUTE_STEP = 5;

function norm12(h: number): number {
  const x = h % 12;
  return x === 0 ? 12 : x;
}

export default function ClockFace({
  hours,
  minutes,
  onChange,
  disabled = false,
  size = 200,
  showDigits = true,
}: Props) {
  const [hand, setHand] = useState<"hour" | "minute">("hour");
  const svgRef = useRef<SVGSVGElement>(null);
  const h12 = norm12(hours);
  const hourAngle = ((h12 % 12) + minutes / 60) * 30;
  const minuteAngle = minutes * 6;
  const live = Boolean(onChange) && !disabled;

  function point(angle: number, length: number) {
    const rad = ((angle - 90) * Math.PI) / 180;
    return { x: 100 + Math.cos(rad) * length, y: 100 + Math.sin(rad) * length };
  }

  function tap(clientX: number, clientY: number) {
    if (!onChange || !svgRef.current || disabled) return;
    const box = svgRef.current.getBoundingClientRect();
    const dx = clientX - (box.left + box.width / 2);
    const dy = clientY - (box.top + box.height / 2);
    // тап в самый центр угла не задаёт — там стрелки, а не циферблат
    if (Math.hypot(dx, dy) < box.width * 0.12) return;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    const turns = ((angle % 360) + 360) % 360;
    if (hand === "hour") {
      onChange(norm12(Math.round(turns / 30)), minutes);
      // дальше обычно ставят минуты — переключаем, но только после тапа
      setHand("minute");
    } else {
      onChange(h12, (Math.round(turns / (6 * MINUTE_STEP)) * MINUTE_STEP) % 60);
    }
  }

  const step = (dh: number, dm: number) => {
    if (!onChange || disabled) return;
    const total = (h12 % 12) * 60 + minutes + dh * 60 + dm;
    const wrapped = ((total % 720) + 720) % 720;
    onChange(norm12(Math.floor(wrapped / 60)), wrapped % 60);
  };

  const hourHand = point(hourAngle, 48);
  const minuteHand = point(minuteAngle, 72);

  return (
    <div className="flex flex-col items-center">
      <svg
        ref={svgRef}
        viewBox="0 0 200 200"
        width={size}
        height={size}
        role="img"
        aria-label={`${h12}:${String(minutes).padStart(2, "0")}`}
        className={live ? "cursor-pointer" : ""}
        onClick={(e) => tap(e.clientX, e.clientY)}
      >
        <circle
          cx="100"
          cy="100"
          r="94"
          className="fill-background stroke-foreground/15"
          strokeWidth="3"
        />
        {Array.from({ length: 60 }, (_, i) => {
          const a = point(i * 6, i % 5 === 0 ? 80 : 85);
          const b = point(i * 6, 90);
          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              className={i % 5 === 0 ? "stroke-foreground/50" : "stroke-foreground/20"}
              strokeWidth={i % 5 === 0 ? 2.5 : 1}
            />
          );
        })}
        {Array.from({ length: 12 }, (_, i) => {
          const n = i === 0 ? 12 : i;
          const p = point(i * 30, 66);
          return (
            <text
              key={n}
              x={p.x}
              y={p.y + 6}
              textAnchor="middle"
              className="fill-foreground font-heading"
              fontSize="18"
            >
              {n}
            </text>
          );
        })}
        <line
          x1="100"
          y1="100"
          x2={hourHand.x}
          y2={hourHand.y}
          className="stroke-foreground"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <line
          x1="100"
          y1="100"
          x2={minuteHand.x}
          y2={minuteHand.y}
          className="stroke-accent-deep"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <circle cx="100" cy="100" r="6" className="fill-foreground" />
      </svg>

      {showDigits && (
        <p className="mt-2 font-mono text-2xl font-semibold" data-clock-digits>
          {h12}:{String(minutes).padStart(2, "0")}
        </p>
      )}

      {onChange && (
        <div className={disabled ? "pointer-events-none opacity-50" : ""}>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm">
            <button
              type="button"
              onClick={() => setHand("hour")}
              aria-pressed={hand === "hour"}
              disabled={disabled}
              className={`rounded-full px-4 py-2 ${
                hand === "hour" ? "bg-accent font-medium text-accent-ink" : "bg-foreground/5"
              }`}
            >
              Часовая
            </button>
            <button
              type="button"
              onClick={() => setHand("minute")}
              aria-pressed={hand === "minute"}
              disabled={disabled}
              className={`rounded-full px-4 py-2 ${
                hand === "minute" ? "bg-accent font-medium text-accent-ink" : "bg-foreground/5"
              }`}
            >
              Минутная
            </button>
          </div>
          <p className="mt-1 text-xs text-foreground/60">
            {hand === "hour" ? "Тапни по часу на циферблате" : "Тапни по минутам на циферблате"}
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-sm">
            <StepButton label="−1 ч" onClick={() => step(-1, 0)} disabled={disabled} />
            <StepButton label="+1 ч" onClick={() => step(1, 0)} disabled={disabled} />
            <StepButton label="−5 м" onClick={() => step(0, -MINUTE_STEP)} disabled={disabled} />
            <StepButton label="+5 м" onClick={() => step(0, MINUTE_STEP)} disabled={disabled} />
          </div>
        </div>
      )}
    </div>
  );
}

function StepButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="min-w-14 rounded-lg bg-foreground/5 px-3 py-2 whitespace-nowrap transition-colors hover:bg-foreground/10"
    >
      {label}
    </button>
  );
}
