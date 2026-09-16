"use client";

import ChoiceExercise from "@/components/ChoiceExercise";
import InputTask from "@/components/InputTask";
import WordIntro from "@/components/WordIntro";
import SkillTrainer, { type TaskApi } from "@/components/SkillTrainer";
import {
  FEMININE_EXAMPLES,
  answerText,
  checkDigits,
  checkNumberWords,
  choiceOptions,
  planNumberSession,
  spokenText,
  stageSummaries,
  withRetry,
  type NumberShow,
} from "@/lib/skills/numbers";

/** Задания, где число звучит: озвучка нужна до показа. */
function audioText(show: NumberShow): string | null {
  return show.mode === "intro" || show.mode === "dictation" || show.mode === "reading"
    ? spokenText(show.item, show.value)
    : null;
}

export default function NumbersPage() {
  return (
    <SkillTrainer<NumberShow, null>
      title="Числа"
      prefix="num"
      unitHint="Число"
      loadContext={async () => null}
      plan={(progress) => planNumberSession(progress)}
      summarize={(progress) => stageSummaries(progress)}
      retry={withRetry}
      audioText={audioText}
      // диктант без звука невозможен — даём читать
      withoutAudio={(show) => (show.mode === "dictation" ? { ...show, mode: "reading" } : null)}
      renderTask={(show, _ctx, api) => <NumberTask show={show} api={api} />}
    />
  );
}

function NumberTask({ show: s, api }: { show: NumberShow; api: TaskApi }) {
  const text = answerText(s.item, s.value);
  const spoken = spokenText(s.item, s.value);
  const example = s.item.kind === "feminine" ? FEMININE_EXAMPLES[s.value] : undefined;
  const exampleLine = example && (
    <p className="mt-2 text-sm text-foreground/70">
      {s.value} {example.ru} — {text} {example.lt}
    </p>
  );

  switch (s.mode) {
    case "intro":
      return (
        <WordIntro
          header="Новое число · повтори по образцу"
          lemma={text}
          ru={String(s.value)}
          example={example ? `${text} ${example.lt} — ${s.value} ${example.ru}` : null}
          audioUrl={api.audioUrl}
          autoPlay={api.autoPlay}
          onNext={(ok) => api.next(ok)}
        />
      );
    case "choice": {
      const { options, correct } = choiceOptions(s.item, s.value, api.rng);
      return (
        <ChoiceExercise
          exercise={{
            question: example
              ? `${s.value} ${example.ru}: ___ ${example.lt}`
              : `Как по-литовски ${s.value}?`,
            options,
            correct,
          }}
          onNext={(ok) => api.next(ok)}
          explain={exampleLine}
        />
      );
    }
    case "typed":
      return (
        <InputTask
          header="Напиши словами"
          prompt={
            <div>
              <p className="font-heading text-5xl font-semibold">{s.value}</p>
              {example && (
                <p className="mt-2 text-lg">
                  ___ {example.lt}{" "}
                  <span className="text-foreground/60">
                    ({s.value} {example.ru})
                  </span>
                </p>
              )}
            </div>
          }
          autoPlay={false}
          placeholder="žodžiais…"
          check={(input) => checkNumberWords(input, text)}
          correctDisplay={text}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    case "dictation":
      return (
        <InputTask
          header="Напиши цифрами, что слышишь"
          prompt={<p className="text-4xl">🎧</p>}
          audioUrl={api.audioUrl}
          autoPlay
          placeholder="123"
          check={(input) => (checkDigits(input, s.value) ? "correct" : "wrong")}
          correctDisplay={`${s.value} — ${spoken}`}
          onNext={(v) => api.next(v === "correct")}
        />
      );
    case "reading":
      return (
        <InputTask
          header="Напиши цифрами"
          prompt={
            <p className="font-heading text-3xl font-semibold [overflow-wrap:anywhere]">{spoken}</p>
          }
          audioUrl={api.audioUrl}
          autoPlay={api.autoPlay}
          placeholder="123"
          check={(input) => (checkDigits(input, s.value) ? "correct" : "wrong")}
          correctDisplay={String(s.value)}
          onNext={(v) => api.next(v === "correct")}
        />
      );
  }
  return null;
}
