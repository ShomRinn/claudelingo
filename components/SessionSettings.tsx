"use client";

import { StrictToggle } from "./SessionNav";
import { playSample } from "@/lib/sound";
import type { ClientSettings } from "@/lib/clientSettings";
import { WORDS_IN_PROGRESS_OPTIONS } from "@/lib/daily";

/**
 * Настройки занятия — один и тот же блок для всех режимов, где есть
 * задания: тренировка дня, словарь, практика урока, марафон. Раньше
 * каждая страница собирала свой набор, и в словаре не было ни строгого
 * режима, ни выключателя звука.
 */
type Props = {
  settings: ClientSettings;
  onChange: (patch: Partial<ClientSettings>) => void;
  /** «Дальше только после верного ответа» — там, где ответ проверяется */
  strict?: { value: boolean; onChange: (on: boolean) => void };
  /** «Целевое удержание» — там, где ответ уходит в интервалы повторений */
  showRetention?: boolean;
  /** размер сессии — только у тренировки дня */
  sessionSize?: { value: number; options: number[]; onChange: (n: number) => void };
  /** сколько слов учим одновременно — там, где вводятся новые слова */
  showWordsInProgress?: boolean;
};

export default function SessionSettings({
  settings,
  onChange,
  strict,
  showRetention = false,
  sessionSize,
  showWordsInProgress = false,
}: Props) {
  return (
    <div className="mt-8 space-y-3 rounded-2xl bg-surface p-4 text-sm shadow-sm">
      {strict && <StrictToggle strict={strict.value} onChange={strict.onChange} />}

      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="text-foreground/70">Звук при верном ответе</span>
        <input
          type="checkbox"
          checked={settings.successSound}
          onChange={(e) => {
            onChange({ successSound: e.target.checked });
            if (e.target.checked) playSample(); // предпрослушка сигнала
          }}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
      </label>

      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="text-foreground/70">Озвучивать слово автоматически</span>
        <input
          type="checkbox"
          checked={settings.autoPlay}
          onChange={(e) => onChange({ autoPlay: e.target.checked })}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
      </label>

      {showRetention && (
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="retention" className="text-foreground/70">
            Целевое удержание: {Math.round(settings.desiredRetention * 100)}%
          </label>
          <input
            id="retention"
            type="range"
            min={80}
            max={95}
            step={1}
            value={Math.round(settings.desiredRetention * 100)}
            onChange={(e) => onChange({ desiredRetention: Number(e.target.value) / 100 })}
            className="w-40 accent-[var(--color-accent)]"
          />
        </div>
      )}

      {showWordsInProgress && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-foreground/70">Слов в работе одновременно</span>
          <span className="flex gap-1">
            {WORDS_IN_PROGRESS_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onChange({ wordsInProgress: n })}
                className={`rounded-lg px-3 py-1.5 ${
                  settings.wordsInProgress === n
                    ? "bg-accent font-medium text-accent-ink"
                    : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10"
                }`}
              >
                {n}
              </button>
            ))}
          </span>
        </div>
      )}

      {sessionSize && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-foreground/70">Размер сессии</span>
          <span className="flex gap-1">
            {sessionSize.options.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => sessionSize.onChange(n)}
                className={`rounded-lg px-3 py-1.5 ${
                  sessionSize.value === n
                    ? "bg-accent font-medium text-accent-ink"
                    : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10"
                }`}
              >
                {n}
              </button>
            ))}
          </span>
        </div>
      )}

      {showWordsInProgress && (
        <p className="text-xs text-foreground/50">
          Новые слова входят по мере того, как прежние доучиваются до «выучено», —
          дни тут ни при чём.
        </p>
      )}

      {showRetention && (
        <p className="text-xs text-foreground/50">
          Ниже удержание — реже повторы и длиннее интервалы; выше — наоборот.
        </p>
      )}
    </div>
  );
}
