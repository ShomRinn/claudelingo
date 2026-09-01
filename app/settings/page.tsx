"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import {
  DEFAULT_SETTINGS,
  saveSettings,
  type ClientSettings,
} from "@/lib/clientSettings";
import { playSample, SOUND_STYLES } from "@/lib/sound";
import type { SuccessSoundStyle } from "@/lib/clientSettings";

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready" };

/** Смена темы на лету — DOM вне React, поэтому отдельной функцией. */
function applyTheme(theme: ClientSettings["theme"]) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

export default function SettingsPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/settings").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить настройки." });
      return;
    }
    const body = await res.json();
    setSettings(body.settings);
    saveSettings(body.settings); // localStorage — мгновенный источник для страниц
    setState({ phase: "ready" });
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  function patch(p: Partial<ClientSettings>) {
    setSettings((prev) => ({ ...prev, ...p }));
    setSavedAt(null);
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings }),
    }).catch(() => null);
    if (res?.ok) {
      const body = await res.json();
      setSettings(body.settings);
      saveSettings(body.settings);
      setSavedAt(1);
    }
    setSaving(false);
  }

  function row(label: string, control: React.ReactNode, hint?: string) {
    return (
      <div className="flex items-center justify-between gap-4 py-3">
        <div>
          <p className="font-medium">{label}</p>
          {hint && <p className="text-xs text-foreground/60">{hint}</p>}
        </div>
        <div className="shrink-0">{control}</div>
      </div>
    );
  }

  function chips<T extends string | number>(
    value: T,
    options: [T, string][],
    onPick: (v: T) => void,
  ) {
    return (
      <span className="flex flex-wrap justify-end gap-1">
        {options.map(([v, label]) => (
          <button
            key={String(v)}
            type="button"
            onClick={() => onPick(v)}
            className={`rounded-full px-3.5 py-2 text-xs font-medium ${
              value === v
                ? "bg-accent text-accent-ink"
                : "bg-foreground/5 text-foreground/70 hover:bg-foreground/10"
            }`}
          >
            {label}
          </button>
        ))}
      </span>
    );
  }

  function toggle(value: boolean, onPick: (v: boolean) => void) {
    return chips(value ? "on" : "off", [["on", "вкл"], ["off", "выкл"]], (v) =>
      onPick(v === "on"),
    );
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <Link href="/" className="text-sm text-foreground/70 hover:text-foreground">
          ← К программе
        </Link>
        <h1 className="mt-2 font-heading text-3xl font-semibold">Настройки</h1>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Загружаю настройки…" />
          </div>
        )}

        {state.phase === "error" && (
          <div className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5">
            <p className="text-sm text-danger">{state.message}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink"
            >
              Попробовать ещё раз
            </button>
          </div>
        )}

        {state.phase === "ready" && (
          <div className="mt-6 space-y-6">
            <section className="rounded-2xl bg-surface p-6 shadow-sm">
              <h2 className="font-heading text-lg font-semibold">Повторения</h2>
              <div className="mt-2 divide-y divide-foreground/10">
                {row(
                  `Целевое удержание: ${Math.round(settings.desiredRetention * 100)}%`,
                  <input
                    type="range"
                    min={80}
                    max={95}
                    step={1}
                    value={Math.round(settings.desiredRetention * 100)}
                    onChange={(e) => patch({ desiredRetention: Number(e.target.value) / 100 })}
                    className="w-40 accent-[var(--color-accent)]"
                  />,
                  "ниже — реже повторы и длиннее интервалы FSRS",
                )}
                {row(
                  "Размер тренировки дня",
                  chips(settings.dailySize, [[15, "15"], [25, "25"], [40, "40"]], (v) =>
                    patch({ dailySize: v }),
                  ),
                )}
                {row(
                  "Направление карточек «Ввод»",
                  chips(
                    settings.cardDirection,
                    [
                      ["mixed", "чередовать"],
                      ["lt_ru", "lt→ru"],
                      ["ru_lt", "ru→lt"],
                    ],
                    (v) => patch({ cardDirection: v }),
                  ),
                )}
              </div>
            </section>

            <section className="rounded-2xl bg-surface p-6 shadow-sm">
              <h2 className="font-heading text-lg font-semibold">Звук и подача</h2>
              <div className="mt-2 divide-y divide-foreground/10">
                {row(
                  "Автоозвучка карточек",
                  toggle(settings.autoPlay, (v) => patch({ autoPlay: v })),
                )}
                {row(
                  "Звук при верном ответе",
                  toggle(settings.successSound, (v) => patch({ successSound: v })),
                  "тихий короткий сигнал после правильного ответа",
                )}
                {settings.successSound &&
                  row(
                    "Стиль звука",
                    chips(
                      settings.successSoundStyle,
                      SOUND_STYLES.map((s) => [s.id, s.label] as [string, string]),
                      (v) => {
                        patch({ successSoundStyle: v as SuccessSoundStyle });
                        playSample(v as SuccessSoundStyle); // предпрослушка
                      },
                    ),
                    "нажми вариант, чтобы послушать",
                  )}
                {row(
                  "Голос озвучки фраз",
                  chips(
                    settings.ttsVoice,
                    [
                      ["george", "George"],
                      ["sarah", "Sarah"],
                    ],
                    (v) => patch({ ttsVoice: v }),
                  ),
                  "слова словаря уже озвучены основным голосом",
                )}
                {row(
                  "Показ фразы в обратном диктанте",
                  chips(settings.recallSeconds, [[3, "3с"], [4, "4с"], [5, "5с"]], (v) =>
                    patch({ recallSeconds: v }),
                  ),
                )}
                {row(
                  "Напоминание «произнеси вслух»",
                  toggle(settings.productionEffect, (v) => patch({ productionEffect: v })),
                )}
                {row(
                  "Тема",
                  chips(
                    settings.theme,
                    [
                      ["system", "системная"],
                      ["light", "светлая"],
                      ["dark", "тёмная"],
                    ],
                    (v) => {
                      patch({ theme: v });
                      // мгновенное переключение, не дожидаясь «Сохранить»
                      applyTheme(v);
                      saveSettings({ ...settings, theme: v });
                    },
                  ),
                )}
              </div>
            </section>

            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
            >
              {saving ? "Сохраняю…" : savedAt ? "Сохранено ✓" : "Сохранить"}
            </button>

            <section className="rounded-2xl bg-surface p-6 shadow-sm">
              <h2 className="font-heading text-lg font-semibold">Данные</h2>
              <p className="mt-1 text-sm text-foreground/70">
                Полный JSON-дамп: программа, уроки, словарь с FSRS-состоянием, ошибки и
                весь сгенерированный контент.
              </p>
              <a
                href="/api/export"
                download
                className="mt-4 inline-block w-full rounded-xl border border-accent/40 bg-surface px-4 py-3 text-center font-medium text-accent-deep hover:bg-accent/10"
              >
                ⬇ Скачать бэкап
              </a>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
