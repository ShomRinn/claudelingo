"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Spinner from "@/components/Spinner";
import Mascot from "@/components/Mascot";
import ChoiceExercise, { type ChoiceExerciseData } from "@/components/ChoiceExercise";
import AssembleExercise, { type AssembleExerciseData } from "@/components/AssembleExercise";
import {
  advanceSession,
  createSession,
  currentItem,
  isDone,
  remainingCount,
  type Session,
} from "@/lib/session";
import InputTask from "@/components/InputTask";
import { routeMistakes, type MistakeLike, type MorphTarget } from "@/lib/mistakeRouting";
import { CASE_QUESTIONS } from "@/lib/morph/types";
import { checkLtAnswer } from "@/lib/typedReview";
import { checkTyped } from "@/lib/answer";

type VocabEntry = { lemma: string; ru: string };

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

type Mistake = MistakeLike;

type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "done" }
  | { phase: "ready"; session: Session<Mistake> };

/** Правильный ответ для строки списка: перевод, текст варианта или строка-ответ. */
function mistakeAnswerText(m: Mistake): string {
  const p = m.payload;
  if (typeof p.ru === "string" && p.ru) return p.ru;
  if (Array.isArray(p.options) && typeof p.correct === "number") {
    return String(p.options[p.correct] ?? "");
  }
  if (typeof p.correct === "string") return p.correct;
  if (typeof p.lt === "string") return p.lt;
  return "";
}

export default function MistakesPage() {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [morphTargets, setMorphTargets] = useState<MorphTarget[]>([]);
  const [attempt, setAttempt] = useState(0);
  // режим правки: список всех неотработанных ошибок с ✓/🗑
  const [manage, setManage] = useState(false);
  const [allMistakes, setAllMistakes] = useState<Mistake[]>([]);
  // словарь: варианты-обманки для выбора и подсказка проверке ввода
  const [vocab, setVocab] = useState<VocabEntry[]>([]);
  const [manageBusy, setManageBusy] = useState(false);
  const [manageError, setManageError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/mistake").catch(() => null);
    if (!res?.ok) {
      setState({ phase: "error", message: "Не удалось загрузить ошибки." });
      return;
    }
    const body = await res.json();
    setAllMistakes(body.mistakes as Mistake[]);
    const vocabRes = await fetch("/api/vocab").catch(() => null);
    if (vocabRes?.ok) {
      const vb = await vocabRes.json();
      setVocab((vb.words as VocabEntry[]).map((w) => ({ lemma: w.lemma, ru: w.ru })));
    }
    // взвешивание (шаг 47): лексика — карточками + слово в повторы,
    // морфология — целевыми дриллами по парадигме
    const routed = routeMistakes(body.mistakes as Mistake[]);
    setMorphTargets(routed.morphTargets);
    const lexicalWordIds = [
      ...new Set(routed.lexical.map((m) => m.word_id).filter(Boolean)),
    ];
    if (lexicalWordIds.length > 0) {
      void fetch("/api/mistake/requeue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wordIds: lexicalWordIds }),
      }).catch(() => null);
    }
    const cardMistakes = [...routed.lexical, ...routed.other];
    if (cardMistakes.length === 0 && routed.morphTargets.length === 0) {
      setState({ phase: "done" });
    } else if (cardMistakes.length === 0) {
      setState({ phase: "done" }); // карточек нет — остались только дриллы ниже
    } else {
      setState({ phase: "ready", session: createSession<Mistake>(cardMistakes) });
    }
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  async function resolve(correct: boolean) {
    if (state.phase !== "ready") return;
    const mistake = currentItem(state.session);
    if (!mistake) return;
    if (correct) {
      const res = await fetch("/api/mistake/clear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: mistake.id }),
      }).catch(() => null);
      if (!res?.ok && res?.status !== 404) {
        // не удалось вычистить — не помечаем отработанной, иначе счётчики разойдутся
        setState({
          phase: "error",
          message: "Не удалось сохранить отработку. Обнови страницу.",
        });
        return;
      }
    }
    const next = advanceSession(state.session, correct ? "good" : "again");
    setAttempt((n) => n + 1);
    if (isDone(next)) {
      setState({ phase: "done" });
    } else {
      setState({ phase: "ready", session: next });
    }
  }

  /** ✓ — отметить отработанной (остаётся в истории), 🗑 — удалить запись. */
  async function manageAction(m: Mistake, action: "clear" | "delete") {
    if (manageBusy) return;
    if (
      action === "delete" &&
      !confirm(`Удалить запись об ошибке «${String(m.payload.lemma ?? m.payload.question ?? m.id)}»?`)
    ) {
      return;
    }
    setManageBusy(true);
    setManageError(null);
    const res =
      action === "clear"
        ? await fetch("/api/mistake/clear", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: m.id }),
          }).catch(() => null)
        : await fetch(`/api/mistake/${m.id}`, { method: "DELETE" }).catch(() => null);
    setManageBusy(false);
    if (!res || (res.status !== 200 && res.status !== 204)) {
      setManageError("Не получилось. Попробуй ещё раз.");
      return;
    }
    // перезагрузка очереди: счётчики и сессия должны сойтись с БД
    setState({ phase: "loading" });
    await load();
  }

  const mistake = state.phase === "ready" ? currentItem(state.session) : null;

  /** Слова словаря для проверки ввода (пары «lietuvis / lietuvė» — раздельно). */
  const dictionary = useMemo(
    () => vocab.flatMap((w) => w.lemma.split("/").map((p) => p.trim())),
    [vocab],
  );

  /**
   * Лексический промах отрабатывается настоящим заданием, а не самопроверкой:
   * пропуск в предложении, выбор слова или ввод — что позволяет payload.
   * Набор фиксируется на ошибку, чтобы варианты не прыгали при перерисовке.
   */
  const lexicalTask = useMemo(() => {
    if (!mistake) return null;
    const isLexical =
      mistake.kind === "lexical" ||
      mistake.kind === "diacritic" ||
      mistake.source === "flashcard";
    if (!isLexical) return null;
    const p = mistake.payload;
    const lemma = typeof p.lemma === "string" ? p.lemma : "";
    const ru = typeof p.ru === "string" ? p.ru : "";
    const sentence = typeof p.question === "string" ? p.question : "";
    const answer = typeof p.correct === "string" ? p.correct : "";
    if (sentence && answer) return { kind: "cloze" as const, sentence, ru, answer };
    if (!lemma || !ru) return null;
    const distractors = vocab.filter((w) => w.lemma !== lemma && w.ru !== ru);
    // чередуем ввод и выбор: id ошибки даёт стабильный, но разный тип
    if (mistake.id % 2 === 0 && distractors.length >= 3) {
      const options = shuffled([
        lemma,
        ...shuffled(distractors).slice(0, 3).map((w) => w.lemma),
      ]);
      return {
        kind: "choice" as const,
        ru,
        options,
        correct: options.indexOf(lemma),
      };
    }
    return { kind: "typed" as const, ru, lemma };
    // варианты пересобираем только при смене ошибки
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mistake?.id, vocab]);

  return (
    <main className="flex flex-1 justify-center p-6">
      <div className="w-full max-w-xl">
        <div className="flex items-center justify-between">
          <Link href="/program" className="text-sm text-foreground/70 hover:text-foreground">
            ← К программе
          </Link>
          <span className="flex items-center gap-3">
            {state.phase === "ready" && !manage && (
              <span className="text-sm text-foreground/70">
                осталось: {remainingCount(state.session)}
              </span>
            )}
            {/* кнопка нужна и на пустом списке: иначе из режима правки
                не выйти, когда удалил последнюю ошибку */}
            {(manage || allMistakes.length > 0) && (
              <button
                type="button"
                onClick={() => setManage((v) => !v)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                  manage
                    ? "bg-accent text-accent-ink"
                    : "bg-foreground/5 text-foreground/80 hover:bg-foreground/10"
                }`}
              >
                {manage ? "Готово" : "✎ Правка"}
              </button>
            )}
          </span>
        </div>

        {manage && (
          <div className="mt-4 space-y-2">
            {manageError && (
              <p className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
                {manageError}
              </p>
            )}
            {allMistakes.length === 0 && (
              <p className="rounded-2xl bg-surface p-5 text-sm text-foreground/70 shadow-sm">
                Неотработанных ошибок нет.
              </p>
            )}
            {allMistakes.map((m) => (
              <div key={m.id} className="flex items-center gap-2 rounded-2xl bg-surface p-4 shadow-sm">
                <div className="w-full min-w-0">
                  <p className="truncate text-sm font-medium">
                    {String(m.payload.lemma ?? m.payload.question ?? "—")}
                  </p>
                  <p className="truncate text-xs text-foreground/60">
                    {mistakeAnswerText(m)}
                    {m.source ? ` · ${m.source}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={manageBusy}
                  onClick={() => void manageAction(m, "clear")}
                  aria-label="Отметить отработанной"
                  title="Отметить отработанной"
                  className="shrink-0 rounded-lg px-2 py-1 text-success hover:bg-success/10 disabled:opacity-40"
                >
                  ✓
                </button>
                <button
                  type="button"
                  disabled={manageBusy}
                  onClick={() => void manageAction(m, "delete")}
                  aria-label="Удалить запись"
                  title="Удалить запись"
                  className="shrink-0 rounded-lg px-2 py-1 text-danger hover:bg-danger/10 disabled:opacity-40"
                >
                  🗑
                </button>
              </div>
            ))}
          </div>
        )}

        {state.phase === "loading" && (
          <div className="mt-6">
            <Spinner text="Собираю ошибки…" />
          </div>
        )}

        {state.phase === "error" && (
          <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">
            {state.message}
          </p>
        )}

        {!manage && morphTargets.length > 0 && state.phase !== "loading" && (
          <div className="mt-4 rounded-2xl bg-surface p-5 shadow-sm">
            <p className="text-sm font-medium tracking-wide text-accent uppercase">
              Формы слова
            </p>
            <p className="mt-1 text-sm text-foreground/70">
              Здесь ты ошибся не в самом слове, а в его форме. Прогони все формы —
              так запомнится, когда какая нужна.
            </p>
            <div className="mt-3 space-y-2">
              {morphTargets.map((t) => (
                <Link
                  key={t.wordId}
                  href={`/targeted/${t.wordId}?weak=${t.weakCases.join(",")}&mid=${t.mistakeIds.join(",")}`}
                  className="block rounded-xl bg-foreground/5 px-4 py-3 text-sm font-medium transition-colors hover:bg-accent/10"
                >
                  {t.lemma} — потренировать формы
                  {t.weakCases.length > 0 && (
                    <span className="text-foreground/70">
                      {" "}
                      (не даётся: {t.weakCases.map((c) => CASE_QUESTIONS[c] ?? c).join(", ")})
                    </span>
                  )}{" "}
                  →
                </Link>
              ))}
            </div>
          </div>
        )}

        {!manage && state.phase === "done" && (
          <div className="mt-10 rounded-2xl bg-surface p-10 text-center shadow-sm">
            <div className="flex justify-center">
              <Mascot mood="happy" size={110} />
            </div>
            <p className="mt-2 font-heading text-3xl font-semibold text-success">
              {morphTargets.length > 0 ? "Карточки отработаны!" : "Ошибок нет!"}
            </p>
            <p className="mt-2 text-foreground/70">
              {morphTargets.length > 0
                ? "Остались тренировки форм — они выше."
                : "Все промахи отработаны. Так держать."}
            </p>
          </div>
        )}

        {!manage && mistake && (
          <div className="mt-6">
            <p className="mb-3 text-sm font-medium tracking-wide text-accent uppercase">
              Работа над ошибками
            </p>
            <div className="rounded-2xl bg-surface p-6 shadow-sm">
              {lexicalTask?.kind === "cloze" && (
                <InputTask
                  key={`${mistake.id}:${attempt}`}
                  header="Заполни пропуск"
                  prompt={
                    <div>
                      <p className="font-heading text-2xl font-semibold">
                        {lexicalTask.sentence}
                      </p>
                      {lexicalTask.ru && (
                        <p className="mt-1 text-sm text-foreground/70">{lexicalTask.ru}</p>
                      )}
                    </div>
                  }
                  placeholder="слово…"
                  check={(input) => checkTyped(input, lexicalTask.answer, { dictionary })}
                  correctDisplay={lexicalTask.answer}
                  onNext={(v) => void resolve(v !== "wrong")}
                />
              )}

              {lexicalTask?.kind === "choice" && (
                <div>
                  <p className="mb-3 text-center text-sm text-foreground/70">
                    Выбери правильное слово
                  </p>
                  <ChoiceExercise
                    key={`${mistake.id}:${attempt}`}
                    exercise={{
                      question: lexicalTask.ru,
                      options: lexicalTask.options,
                      correct: lexicalTask.correct,
                    }}
                    onNext={(ok) => void resolve(ok)}
                  />
                </div>
              )}

              {lexicalTask?.kind === "typed" && (
                <InputTask
                  key={`${mistake.id}:${attempt}`}
                  header="Переведи на литовский"
                  prompt={
                    <p className="font-heading text-3xl font-semibold">{lexicalTask.ru}</p>
                  }
                  placeholder="žodis…"
                  check={(input) => checkLtAnswer(input, lexicalTask.lemma, { dictionary })}
                  correctDisplay={lexicalTask.lemma}
                  onNext={(v) => void resolve(v !== "wrong")}
                />
              )}

              {mistake.source === "lesson-choice" && (
                <ChoiceExercise
                  key={`${mistake.id}:${attempt}`}
                  exercise={mistake.payload as unknown as ChoiceExerciseData}
                  onNext={(ok) => void resolve(ok)}
                />
              )}

              {mistake.source === "lesson-assemble" && (
                <AssembleExercise
                  key={`${mistake.id}:${attempt}`}
                  exercise={mistake.payload as unknown as AssembleExerciseData}
                  onNext={(ok) => void resolve(ok)}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
