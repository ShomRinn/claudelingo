"use client";

import ChoiceExercise from "@/components/ChoiceExercise";
import InputTask from "@/components/InputTask";
import WordIntro from "@/components/WordIntro";
import SkillTrainer, { type TaskApi } from "@/components/SkillTrainer";
import {
  CASES,
  NOUN_CLASSES,
  askOptions,
  buildQuestionItems,
  checkForm,
  checkQuestionWord,
  endingOf,
  formOf,
  formOptions,
  frameOf,
  isPlural,
  nounOf,
  planQuestionSession,
  questionAudioText,
  questionStages,
  withQuestionRetry,
  wordOptions,
  type QuestionItem,
  type QuestionShow,
} from "@/lib/skills/questions";
import { loadQuestionNouns } from "@/lib/skills/questionNouns";

type Ctx = { items: QuestionItem[] };

export default function QuestionsPage() {
  return (
    <SkillTrainer<QuestionShow, Ctx>
      title="Вопросы"
      prefix="q"
      unitHint="Вопрос или окончание"
      loadContext={async () => ({ items: buildQuestionItems(await loadQuestionNouns()) })}
      plan={(progress, ctx) => planQuestionSession(ctx.items, progress)}
      summarize={(progress, ctx) => questionStages(ctx.items, progress)}
      retry={withQuestionRetry}
      audioText={(show) => questionAudioText(show)}
      // диктант без звука невозможен — пишем по переводу
      withoutAudio={(show) => (show.mode === "dictation" ? { ...show, mode: "typed" } : null)}
      renderTask={(show, _ctx, api) => <QuestionTask show={show} api={api} />}
    />
  );
}

function QuestionTask({ show, api }: { show: QuestionShow; api: TaskApi }) {
  const item = show.item;
  if (item.kind === "word") {
    const w = item.word;
    switch (show.mode) {
      case "intro":
        return (
          <WordIntro
            header="Новый вопрос · повтори по образцу"
            lemma={w.lt}
            ru={w.ru}
            audioUrl={api.audioUrl}
            autoPlay={api.autoPlay}
            onNext={(ok) => api.next(ok)}
          />
        );
      case "choice": {
        const { options, correct } = wordOptions(w, "lt", api.rng);
        return (
          <ChoiceExercise
            exercise={{ question: `Как спросить «${w.ru}»?`, options, correct }}
            onNext={(ok) => api.next(ok)}
          />
        );
      }
      case "meaning": {
        const { options, correct } = wordOptions(w, "ru", api.rng);
        return (
          <ChoiceExercise
            exercise={{ question: `Что значит «${w.lt}»?`, options, correct }}
            onNext={(ok) => api.next(ok)}
          />
        );
      }
      case "typed":
        return (
          <InputTask
            header="Как спросить по-литовски"
            prompt={<p className="font-heading text-3xl font-semibold">{w.ru}</p>}
            autoPlay={false}
            placeholder="klausimas…"
            check={(input) => checkQuestionWord(input, w.lt)}
            correctDisplay={w.lt}
            onNext={(v) => api.next(v !== "wrong", v === "correct")}
          />
        );
      case "dictation":
        return (
          <InputTask
            header="Напиши вопрос, который слышишь"
            prompt={<p className="text-4xl">🎧</p>}
            audioUrl={api.audioUrl}
            autoPlay
            placeholder="ką girdi…"
            check={(input) => checkQuestionWord(input, w.lt)}
            correctDisplay={`${w.lt} — ${w.ru}`}
            onNext={(v) => api.next(v !== "wrong", v === "correct")}
          />
        );
    }
    return null;
  }

  const noun = nounOf(show);
  if (!noun) return null;
  const c = CASES[item.caseCode];
  const form = formOf(noun, item.caseCode);
  const forms = Object.values(noun.forms).filter(Boolean);
  const ending = endingOf(item.cls, item.caseCode);
  const clsTitle = NOUN_CLASSES.find((x) => x.code === item.cls)?.title ?? "";
  const question = (
    <p className="mt-2 text-lg">
      <span className="font-semibold">{c.label}</span>{" "}
      <span className="text-foreground/60">— {c.ru}</span>
    </p>
  );
  const word = (
    <p className="font-heading text-3xl font-semibold [overflow-wrap:anywhere]">
      {noun.lemma} <span className="text-lg font-normal text-foreground/60">— {noun.ru}</span>
    </p>
  );

  switch (show.mode) {
    case "intro":
      return (
        <InputTask
          header="Новое окончание · повтори по образцу"
          prompt={
            <div>
              <p className="text-sm text-foreground/70">
                Слова на {clsTitle} · {c.label} ({c.ru}) → -{ending}
              </p>
              <p className="mt-3 font-heading text-3xl font-semibold [overflow-wrap:anywhere]">
                {noun.lemma} →{" "}
                <span>
                  {form.slice(0, form.length - ending.length)}
                  <span className="text-accent">{form.slice(form.length - ending.length)}</span>
                </span>
              </p>
              <p className="mt-1 text-sm text-foreground/60">{noun.ru}</p>
            </div>
          }
          audioUrl={api.audioUrl}
          autoPlay={api.autoPlay}
          placeholder="повтори форму…"
          check={(input) => checkForm(input, form, forms)}
          correctDisplay={form}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    case "choice": {
      const { options, correct } = formOptions(noun, item.caseCode, api.rng);
      return (
        <ChoiceExercise
          exercise={{
            question: `${noun.lemma} — ${noun.ru} → ${c.label} ${c.ru}`,
            options,
            correct,
          }}
          onNext={(ok) => api.next(ok)}
        />
      );
    }
    case "typed":
      return (
        <InputTask
          header="Впиши слово в форме под вопрос"
          prompt={
            <div>
              {word}
              {question}
            </div>
          }
          autoPlay={false}
          placeholder="forma…"
          check={(input) => checkForm(input, form, forms)}
          correctDisplay={form}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    case "frame": {
      const frame = frameOf(item.caseCode, api.rng);
      return (
        <InputTask
          header="Вставь слово в нужной форме"
          prompt={
            <div>
              <p className="font-heading text-2xl font-semibold [overflow-wrap:anywhere]">
                {frame.lt}
              </p>
              <p className="mt-1 text-sm text-foreground/60">{frame.ru}</p>
              <p className="mt-3 text-lg">
                {noun.lemma} <span className="text-foreground/60">— {noun.ru}</span>
              </p>
              <p className="mt-1 text-xs font-medium tracking-wide text-accent uppercase">
                {isPlural(item.caseCode) ? "несколько" : "один предмет"}
              </p>
            </div>
          }
          autoPlay={false}
          placeholder="forma…"
          check={(input) => checkForm(input, form, forms)}
          correctDisplay={form}
          note={
            <p className="mt-2 text-sm text-foreground/70">
              {frame.lt.replace("___", form)} — {c.label} {c.ru}
            </p>
          }
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    }
    case "ask": {
      const frame = frameOf(item.caseCode, api.rng);
      const { options, correct } = askOptions(item.caseCode);
      return (
        <ChoiceExercise
          exercise={{
            question: `${frame.lt.replace("___", form)} — на какой вопрос отвечает «${form}»?`,
            options,
            correct,
          }}
          onNext={(ok) => api.next(ok)}
          explain={
            <p className="mt-3 text-sm text-foreground/70">
              {c.label} — {c.ru}: {noun.lemma} → {form}
            </p>
          }
        />
      );
    }
  }
  return null;
}
