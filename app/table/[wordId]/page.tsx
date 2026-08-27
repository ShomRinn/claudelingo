"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Confetti from "@/components/Confetti";
import Mascot from "@/components/Mascot";
import Spinner from "@/components/Spinner";
import WhyButton from "@/components/WhyButton";
import { checkEnding, type EndingVerdict } from "@/lib/morph/ending";
import { pickPrefilled } from "@/lib/morph/table";
import { cellLabel } from "@/lib/morph/transform";
import {
  CASES,
  CASE_LABELS,
  isCompleteNounParadigm,
  type NounFormKey,
} from "@/lib/morph/types";

type Word = {
  id: number;
  lemma: string;
  ru: string;
  stability: number | null;
  morphology: Record<string, string> | null;
};

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "no-table"; word: Word }
  | { phase: "ready"; word: Word; prefilled: Set<NounFormKey> };

const CELL_CLASSES: Record<EndingVerdict, string> = {
  correct: "border-success bg-success/10",
  "diacritic-warning": "border-accent bg-accent/10",
  wrong: "border-danger bg-danger/10",
};

export default function TablePage({ params }: { params: Promise<{ wordId: string }> }) {
  const { wordId } = use(params);
  const [state, setState] = useState<State>({ phase: "loading" });
  const [inputs, setInputs] = useState<Partial<Record<NounFormKey, string>>>({});
  const [verdicts, setVerdicts] = useState<Partial<Record<NounFormKey, EndingVerdict>> | null>(
    null,
  );

  const load = useCallback(async () => {
    const res = await fetch(`/api/morph?wordId=${wordId}`).catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить слово." });
      return;
    }
    const { word } = (await res.json()) as { word: Word };
    if (!word.morphology || !isCompleteNounParadigm(word.morphology)) {
      setState({ phase: "no-table", word });
      return;
    }
    setState({
      phase: "ready",
      word,
      prefilled: pickPrefilled(word.stability ?? 0),
    });
    setInputs({});
    setVerdicts(null);
  }, [wordId]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const ready = state.phase === "ready" ? state : null;
  const morphology = ready?.word.morphology ?? {};
  const wordForms = [...new Set(Object.values(morphology))];
  const editableKeys = ready
    ? (Object.keys(morphology) as NounFormKey[]).filter((k) => !ready.prefilled.has(k))
    : [];
  const allFilled = editableKeys.every((k) => (inputs[k] ?? "").trim().length > 0);

  function check() {
    if (!ready || verdicts !== null || !allFilled) return;
    const result: Partial<Record<NounFormKey, EndingVerdict>> = {};
    const wrongCells: { key: string; answered: string; correct: string }[] = [];
    for (const key of editableKeys) {
      const v = checkEnding(inputs[key] ?? "", morphology[key], wordForms);
      result[key] = v;
      if (v === "wrong") {
        wrongCells.push({ key, answered: (inputs[key] ?? "").trim(), correct: morphology[key] });
      }
    }
    setVerdicts(result);
    if (wrongCells.length > 0) {
      // промахи таблицы — одной записью в «Работу над ошибками»
      void fetch("/api/mistake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wordId: ready.word.id,
          kind: "morph",
          source: "table",
          payload: { lemma: ready.word.lemma, ru: ready.word.ru, cells: wrongCells },
        }),
      }).catch(() => null);
    }
  }

  const wrongCount = verdicts
    ? Object.values(verdicts).filter((v) => v === "wrong").length
    : 0;

  function cell(key: NounFormKey) {
    if (!ready) return null;
    if (ready.prefilled.has(key)) {
      return <span className="text-foreground/80">{morphology[key]}</span>;
    }
    const verdict = verdicts?.[key];
    return (
      <span className="block">
        <input
          type="text"
          value={inputs[key] ?? ""}
          disabled={verdicts !== null}
          onChange={(e) => setInputs((prev) => ({ ...prev, [key]: e.target.value }))}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className={`w-full rounded-md border bg-background px-2 py-1 text-center outline-none focus:border-accent ${
            verdict ? CELL_CLASSES[verdict] : "border-foreground/15"
          }`}
        />
        {verdict && verdict !== "correct" && (
          <span className="mt-0.5 block text-xs text-foreground/70">{morphology[key]}</span>
        )}
      </span>
    );
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-lg">
        <div className="flex items-center justify-between">
          <Link href="/vocab" className="text-sm text-foreground/70 hover:text-foreground">
            ← К словам
          </Link>
        </div>

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Загружаю таблицу…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {state.phase === "no-table" && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="idle" size={110} />
            </div>
            <p className="mt-4 font-heading text-2xl font-semibold">
              У «{state.word.lemma}» нет таблицы склонения
            </p>
            <p className="mt-2 text-sm text-foreground/70">
              Либо это несклоняемое слово, либо формы ещё не заполнены (кнопка «Заполнить
              формы» на странице слов).
            </p>
          </div>
        )}

        {ready && (
          <div className="card-enter mt-4 rounded-2xl bg-surface p-6 shadow-sm">
            <p className="text-center text-sm text-foreground/70">Таблица склонения</p>
            <h1 className="mt-1 text-center font-heading text-3xl font-semibold">
              {ready.word.lemma}
            </h1>
            <p className="mt-1 text-center text-sm text-foreground/70">{ready.word.ru}</p>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full border-separate border-spacing-y-1 text-sm">
                <thead>
                  <tr className="text-foreground/70">
                    <th className="pr-2 text-left font-normal">падеж</th>
                    <th className="px-2 text-center font-normal">ед. ч.</th>
                    <th className="px-2 text-center font-normal">мн. ч.</th>
                  </tr>
                </thead>
                <tbody>
                  {CASES.map((caseKey) => (
                    <tr key={caseKey}>
                      <td className="pr-2 text-xs text-foreground/70">
                        {CASE_LABELS[caseKey]}
                      </td>
                      <td className="px-2 text-center">{cell(`vns_${caseKey}`)}</td>
                      <td className="px-2 text-center">{cell(`dgs_${caseKey}`)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {verdicts === null ? (
              <button
                type="button"
                disabled={!allFilled}
                onClick={check}
                className="mt-5 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink disabled:opacity-40"
              >
                Проверить таблицу
              </button>
            ) : (
              <div className="relative mt-5 overflow-hidden text-center">
                {wrongCount === 0 && <Confetti />}
                <p
                  className={`font-medium ${wrongCount === 0 ? "text-success" : "text-danger"}`}
                >
                  {wrongCount === 0
                    ? "Вся таблица верна!"
                    : `Ошибок: ${wrongCount} — правильные формы под ячейками`}
                </p>
                {editableKeys
                  .filter((k) => verdicts[k] === "wrong")
                  .map((k) => (
                    <div key={k} className="mt-1 text-sm text-foreground/70">
                      <span className="font-mono font-medium">{morphology[k]}</span>{" "}
                      <span className="text-foreground/70">({cellLabel(k)})</span>
                      <WhyButton
                        lemma={ready.word.lemma}
                        form={morphology[k]}
                        hint={cellLabel(k)}
                      />
                    </div>
                  ))}
                <button
                  type="button"
                  onClick={() => {
                    setState({ phase: "loading" });
                    started.current = false;
                    void load();
                  }}
                  className="mt-4 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
                >
                  Ещё раз (новые ячейки)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
