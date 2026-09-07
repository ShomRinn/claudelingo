"use client";

import { useMemo, useState } from "react";
import { playCorrectSound } from "@/lib/sound";

type Props = {
  /** литовское слово (пары «a / b» — собирается первая часть) */
  lemma: string;
  /** русский перевод — подсказка, что собирать */
  ru: string;
  /** подпись типа задания */
  header?: string;
  /** блок над заданием: при знакомстве здесь показывают само слово */
  sample?: React.ReactNode;
  onNext: (wasCorrect: boolean) => void;
};

/** Целевое слово: первая часть пары, без пробелов по краям. */
export function assembleTarget(lemma: string): string {
  return lemma.split("/")[0].trim();
}

function shuffle<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Собери слово по буквам: тапай плитки в нужном порядке. */
export default function LetterAssemble({ lemma, ru, header, sample, onNext }: Props) {
  const target = assembleTarget(lemma);
  // буквы адресуются индексом — в слове бывают повторы
  const pool = useMemo(() => {
    const letters = [...target];
    let mixed = shuffle(letters);
    // перемешивание не должно случайно дать готовый ответ
    if (mixed.join("") === target && letters.length > 1) {
      mixed = [...mixed.slice(1), mixed[0]];
    }
    return mixed;
    // слово фиксировано на всю жизнь карточки (key на родителе)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [picked, setPicked] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);

  const answer = picked.map((i) => pool[i]).join("");
  const remaining = pool.map((_, i) => i).filter((i) => !picked.includes(i));
  const correct = answer.toLowerCase() === target.toLowerCase();

  function check() {
    setChecked(true);
    if (answer.toLowerCase() === target.toLowerCase()) playCorrectSound();
  }

  return (
    <div className="text-center">
      <p className="text-sm text-foreground/70">{header ?? "Собери слово по буквам"}</p>
      {sample}
      <p className="mt-3 font-heading text-3xl font-semibold">{ru}</p>

      <div
        className={`mt-4 flex min-h-14 flex-wrap items-center justify-center gap-1.5 rounded-xl border px-3 py-2 ${
          !checked
            ? "border-foreground/15 bg-background"
            : correct
              ? "anim-pop border-success bg-success/10"
              : "anim-shake border-danger bg-danger/10"
        }`}
      >
        {picked.length === 0 && (
          <span className="text-sm text-foreground/40">Нажимай на буквы внизу</span>
        )}
        {picked.map((i) => (
          <button
            key={i}
            type="button"
            disabled={checked}
            onClick={() => setPicked((p) => p.filter((x) => x !== i))}
            className="min-w-9 rounded-lg bg-surface px-2.5 py-2 font-mono text-lg shadow-sm"
          >
            {pool[i]}
          </button>
        ))}
      </div>

      <div className="mt-3 flex min-h-11 flex-wrap justify-center gap-1.5">
        {remaining.map((i) => (
          <button
            key={i}
            type="button"
            disabled={checked}
            onClick={() => setPicked((p) => [...p, i])}
            className="min-w-9 rounded-lg border border-foreground/15 bg-surface px-2.5 py-2 font-mono text-lg shadow-sm transition-colors hover:border-accent"
          >
            {pool[i]}
          </button>
        ))}
      </div>

      {checked && !correct && (
        <p className="mt-4 text-sm">
          Правильно: <span className="font-medium text-success">{target}</span>
        </p>
      )}

      {checked ? (
        <button
          type="button"
          onClick={() => onNext(correct)}
          className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
        >
          Дальше
        </button>
      ) : (
        <button
          type="button"
          disabled={picked.length !== pool.length}
          onClick={check}
          className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
        >
          Проверить
        </button>
      )}
    </div>
  );
}
