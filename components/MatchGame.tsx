"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildMatchTiles, type MatchPair, type MatchTile } from "@/lib/match";

type Props = {
  pairs: MatchPair[];
  /** все пары соединены; elapsedMs — время разогрева */
  onDone: (elapsedMs: number) => void;
};

/** Разогрев Match 5×2: соединяй пары тапами; ошибки мягкие. */
export default function MatchGame({ pairs, onDone }: Props) {
  const tiles = useMemo(() => buildMatchTiles(pairs), [pairs]);
  const [selected, setSelected] = useState<MatchTile | null>(null);
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [wrongKeys, setWrongKeys] = useState<Set<string>>(new Set());
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef<number | null>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    startRef.current = Date.now();
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - (startRef.current ?? Date.now())) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (matched.size === pairs.length && pairs.length > 0 && !doneRef.current) {
      doneRef.current = true;
      const ms = Date.now() - (startRef.current ?? Date.now());
      const t = setTimeout(() => onDone(ms), 700);
      return () => clearTimeout(t);
    }
    // onDone стабилен по месту использования
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matched, pairs.length]);

  function tap(tile: MatchTile) {
    if (matched.has(tile.pairId)) return;
    setWrongKeys(new Set());
    if (!selected) {
      setSelected(tile);
      return;
    }
    if (selected.key === tile.key) {
      setSelected(null);
      return;
    }
    if (selected.side === tile.side) {
      setSelected(tile); // перевыбор в той же колонке
      return;
    }
    if (selected.pairId === tile.pairId) {
      setMatched((prev) => new Set([...prev, tile.pairId]));
      setSelected(null);
    } else {
      // неверная пара: подсветка остаётся до следующего тапа
      setWrongKeys(new Set([selected.key, tile.key]));
      setSelected(null);
    }
  }

  function tileClasses(tile: MatchTile): string {
    const base =
      "w-full rounded-xl border px-3 py-3 text-sm font-medium transition-colors";
    if (matched.has(tile.pairId)) {
      return `${base} border-success/40 bg-success/10 text-success opacity-60`;
    }
    if (wrongKeys.has(tile.key)) {
      return `${base} border-danger bg-danger/10 text-danger`;
    }
    if (selected?.key === tile.key) {
      return `${base} border-accent bg-accent/10`;
    }
    return `${base} border-foreground/15 bg-surface hover:border-foreground/30`;
  }

  return (
    <div className="text-center">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium tracking-wide text-accent uppercase">
          Разогрев · собери пары
        </p>
        <span className="text-sm text-foreground/50">{elapsed}с</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="space-y-2">
          {tiles.lt.map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={() => tap(tile)}
              className={tileClasses(tile)}
            >
              {tile.text}
            </button>
          ))}
        </div>
        <div className="space-y-2">
          {tiles.ru.map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={() => tap(tile)}
              className={tileClasses(tile)}
            >
              {tile.text}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
