"use client";

import { useMemo, useState } from "react";

type TopicEntry = { name: string; count: number };

type Props = {
  topics: TopicEntry[];
  /** пустое множество = «все темы» */
  selected: Set<string>;
  /** множественный выбор (карточки) или одна тема (словарь) */
  multi: boolean;
  onChange: (next: Set<string>) => void;
};

/** Порог, после которого в списке появляется поиск. */
const SEARCH_FROM = 7;

/**
 * Выбор тем, переживающий рост словаря: свёрнутая строка-кнопка вместо
 * простыни чипов, внутри — прокручиваемый список с галочками и поиском.
 */
export default function TopicPicker({ topics, selected, multi, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const total = useMemo(() => topics.reduce((n, t) => n + t.count, 0), [topics]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? topics.filter((t) => t.name.toLowerCase().includes(q)) : topics;
  }, [topics, query]);

  const summary =
    selected.size === 0
      ? `Все темы · ${total}`
      : selected.size === 1
        ? shorten([...selected][0], 34)
        : `Выбрано тем: ${selected.size}`;

  function pickAll() {
    onChange(new Set());
    if (!multi) setOpen(false);
  }

  function toggle(name: string) {
    if (!multi) {
      onChange(new Set([name]));
      setOpen(false);
      return;
    }
    const next = new Set(selected);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    // отмечены все темы разом — то же самое, что «Все»
    if (next.size === topics.length) next.clear();
    onChange(next);
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-sm font-medium shadow-sm"
      >
        <span className="truncate">📚 {summary}</span>
        <span className="shrink-0 text-foreground/70">{open ? "▴" : "▾"}</span>
      </button>

      {open && (
        <div className="mt-2 rounded-xl bg-surface p-2 shadow-sm">
          {topics.length >= SEARCH_FROM && (
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Найти тему…"
              className="mb-2 w-full rounded-lg border border-foreground/15 bg-background px-3 py-2 text-sm"
              aria-label="Поиск темы"
            />
          )}
          <ul className="max-h-64 space-y-0.5 overflow-y-auto">
            {!query && (
              <li>
                <button
                  type="button"
                  onClick={pickAll}
                  className={rowClasses(selected.size === 0)}
                >
                  <span className="w-full text-left">Все темы</span>
                  <span className="shrink-0 text-xs text-foreground/60">{total}</span>
                </button>
              </li>
            )}
            {filtered.map((t) => {
              const active = selected.has(t.name);
              return (
                <li key={t.name}>
                  <button type="button" onClick={() => toggle(t.name)} className={rowClasses(active)}>
                    <span aria-hidden className="w-4 shrink-0">
                      {active ? "✓" : ""}
                    </span>
                    <span className="w-full text-left">{t.name}</span>
                    <span className="shrink-0 text-xs text-foreground/60">{t.count}</span>
                  </button>
                </li>
              );
            })}
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-foreground/60">Ничего не нашлось</li>
            )}
          </ul>
          {multi && (
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="mt-2 w-full rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-ink"
            >
              Готово
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function rowClasses(active: boolean): string {
  return `flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
    active
      ? "bg-accent/15 font-medium text-foreground"
      : "text-foreground/80 hover:bg-foreground/5"
  }`;
}

function shorten(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) + "…" : s;
}
