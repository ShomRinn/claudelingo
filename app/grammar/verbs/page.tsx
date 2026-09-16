"use client";

import ChoiceExercise from "@/components/ChoiceExercise";
import InputTask from "@/components/InputTask";
import WordIntro from "@/components/WordIntro";
import SkillTrainer, { type TaskApi } from "@/components/SkillTrainer";
import { checkForm } from "@/lib/skills/questions";
import {
  GROUPS,
  allForms,
  buildVerbItems,
  checkPronoun,
  formOfShow,
  planVerbSession,
  pronounOf,
  pronounOptions,
  verbAudioText,
  verbFormOptions,
  verbOf,
  verbStages,
  whoOptions,
  withVerbRetry,
  type VerbItem,
  type VerbShow,
} from "@/lib/skills/verbs";

type Ctx = { items: VerbItem[] };

/** Глаголы из словаря ученика — их в задания первыми. */
async function loadKnownVerbs(): Promise<Set<string>> {
  const res = await fetch("/api/vocab");
  if (!res.ok) throw new Error("vocab");
  const body = (await res.json()) as { words: { lemma: string }[] };
  return new Set(body.words.map((w) => w.lemma.trim()));
}

const PRONOUN_PREFIX = /^(aš|as|tu|jis|ji|jie|jos|mes|jūs|jus)\s+/i;

export default function VerbsPage() {
  return (
    <SkillTrainer<VerbShow, Ctx>
      title="Глаголы"
      prefix="v"
      unitHint="Слово или окончание"
      loadContext={async () => ({ items: buildVerbItems(await loadKnownVerbs()) })}
      plan={(progress, ctx) => planVerbSession(ctx.items, progress)}
      summarize={(progress, ctx) => verbStages(ctx.items, progress)}
      retry={withVerbRetry}
      audioText={(show) => verbAudioText(show)}
      // диктант без звука невозможен — пишем по переводу
      withoutAudio={(show) => (show.mode === "dictation" ? { ...show, mode: "typed" } : null)}
      renderTask={(show, _ctx, api) => <VerbTask show={show} api={api} />}
    />
  );
}

function VerbTask({ show, api }: { show: VerbShow; api: TaskApi }) {
  const item = show.item;
  if (item.kind === "pronoun") {
    const p = item.pronoun;
    switch (show.mode) {
      case "intro":
        return (
          <WordIntro
            header="Новое слово · повтори по образцу"
            lemma={p.lt}
            ru={p.ru}
            audioUrl={api.audioUrl}
            autoPlay={api.autoPlay}
            onNext={(ok) => api.next(ok)}
          />
        );
      case "choice": {
        const { options, correct } = pronounOptions(p, "lt", api.rng);
        return (
          <ChoiceExercise
            exercise={{ question: `Как сказать «${p.ru}»?`, options, correct }}
            onNext={(ok) => api.next(ok)}
          />
        );
      }
      case "meaning": {
        const { options, correct } = pronounOptions(p, "ru", api.rng);
        return (
          <ChoiceExercise
            exercise={{ question: `Что значит «${p.lt}»?`, options, correct }}
            onNext={(ok) => api.next(ok)}
          />
        );
      }
      case "typed":
        return (
          <InputTask
            header="Как сказать по-литовски"
            prompt={<p className="font-heading text-3xl font-semibold">{p.ru}</p>}
            autoPlay={false}
            placeholder="žodis…"
            check={(input) => checkPronoun(input, p.lt)}
            correctDisplay={p.lt}
            onNext={(v) => api.next(v !== "wrong", v === "correct")}
          />
        );
      case "dictation":
        return (
          <InputTask
            header="Напиши, что слышишь"
            prompt={<p className="text-4xl">🎧</p>}
            audioUrl={api.audioUrl}
            autoPlay
            placeholder="ką girdi…"
            check={(input) => checkPronoun(input, p.lt)}
            correctDisplay={`${p.lt} — ${p.ru}`}
            onNext={(v) => api.next(v !== "wrong", v === "correct")}
          />
        );
    }
    return null;
  }

  const verb = verbOf(show);
  if (!verb) return null;
  const g = GROUPS[item.group];
  const form = formOfShow(show);
  const who = pronounOf(show);
  const forms = allForms(verb);
  const ending = g.endings[["1sg", "2sg", "3", "1pl", "2pl"].indexOf(item.person)];
  // «aš bėgu» тоже верно: местоимение перед формой не мешает
  const check = (input: string) => checkForm(input.trim().replace(PRONOUN_PREFIX, ""), form, forms);
  const verbLine = (
    <p className="mt-2 text-lg">
      {verb.lemma} <span className="text-foreground/60">— {verb.ru}</span>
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
                {g.when} · глаголы как {g.sample} · {who} → -{ending}
              </p>
              <p className="mt-3 font-heading text-3xl font-semibold [overflow-wrap:anywhere]">
                {who} {form.slice(0, form.length - ending.length)}
                <span className="text-accent">{form.slice(form.length - ending.length)}</span>
              </p>
              {verbLine}
            </div>
          }
          audioUrl={api.audioUrl}
          autoPlay={api.autoPlay}
          placeholder="повтори форму…"
          check={check}
          correctDisplay={form}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    case "choice": {
      const { options, correct } = verbFormOptions(show, api.rng);
      return (
        <ChoiceExercise
          exercise={{
            question: `${g.when}: ${who} ___ (${verb.lemma} — ${verb.ru})`,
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
          header="Впиши глагол в нужной форме"
          prompt={
            <div>
              <p className="text-xs font-medium tracking-wide text-accent uppercase">{g.when}</p>
              <p className="mt-2 font-heading text-3xl font-semibold">{who} ___</p>
              {verbLine}
            </div>
          }
          autoPlay={false}
          placeholder="forma…"
          check={check}
          correctDisplay={form}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    case "who": {
      const { options, correct } = whoOptions(show);
      return (
        <ChoiceExercise
          exercise={{
            question: `Кто: ___ ${form}? (${verb.lemma} — ${verb.ru})`,
            options,
            correct,
          }}
          onNext={(ok) => api.next(ok)}
          explain={
            <p className="mt-3 text-sm text-foreground/70">
              {options[correct]} {form}
            </p>
          }
        />
      );
    }
  }
  return null;
}
