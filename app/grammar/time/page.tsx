"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ChoiceExercise from "@/components/ChoiceExercise";
import InputTask from "@/components/InputTask";
import WordIntro from "@/components/WordIntro";
import ClockFace from "@/components/ClockFace";
import SkillTrainer, { type TaskApi } from "@/components/SkillTrainer";
import { checkLtAnswer } from "@/lib/typedReview";
import { playCorrectSound } from "@/lib/sound";
import {
  acceptedPhrases,
  buildTimeItems,
  checkTimeAnswer,
  checkTimeDigits,
  clockHourOf,
  clockText,
  minutesOf,
  phraseOf,
  planTimeSession,
  styleOf,
  timeAudioText,
  timeOptions,
  timeStages,
  to12,
  withTimeRetry,
  wordTimeOptions,
  type TimeItem,
  type TimeShow,
} from "@/lib/skills/time";

type Ctx = { items: TimeItem[] };

export default function TimePage() {
  return (
    <SkillTrainer<TimeShow, Ctx>
      title="Дни и время"
      prefix="t"
      unitHint="Слово или час"
      loadContext={async () => ({ items: buildTimeItems() })}
      plan={(progress, ctx) => planTimeSession(ctx.items, progress)}
      summarize={(progress, ctx) => timeStages(ctx.items, progress)}
      retry={withTimeRetry}
      audioText={(show) => timeAudioText(show)}
      // без звука диктант не сделать — показываем то же самое текстом
      withoutAudio={(show) => (show.mode === "dictation" ? { ...show, mode: "typed" } : null)}
      renderTask={(show, _ctx, api) => <TimeTask show={show} api={api} />}
    />
  );
}

const STYLE_HINT: Record<string, string> = {
  exact: "ровно",
  when: "во сколько?",
  half: "половина следующего часа",
  whenHalf: "во сколько?",
  past: "минуты после часа",
  to: "без скольких",
  official: "официально",
  digital: "как на табло",
};

function TimeTask({ show, api }: { show: TimeShow; api: TaskApi }) {
  const item = show.item;

  if (item.kind === "day" || item.kind === "often") {
    return <WordTask show={show} api={api} />;
  }

  const h = clockHourOf(show);
  const m = minutesOf(show);
  const phrase = phraseOf(show);
  const accepted = acceptedPhrases(show);
  const style = styleOf(show);
  const digits = clockText(h, m);
  const official = item.kind === "official";
  const face = official ? (
    <p className="font-mono text-5xl font-semibold">{digits}</p>
  ) : (
    <ClockFace hours={to12(h)} minutes={m} size={190} showDigits={false} />
  );
  const hint = STYLE_HINT[style] ?? "";

  switch (show.mode) {
    case "intro":
      return (
        <InputTask
          header="Новое время · повтори по образцу"
          prompt={
            <div className="flex flex-col items-center">
              {face}
              <p className="mt-3 font-heading text-2xl font-semibold [overflow-wrap:anywhere]">
                {phrase}
              </p>
              <p className="mt-1 text-xs font-medium tracking-wide text-accent uppercase">
                {digits} · {hint}
              </p>
            </div>
          }
          audioUrl={api.audioUrl}
          autoPlay={api.autoPlay}
          placeholder="повтори…"
          check={(input) => checkTimeAnswer(input, accepted)}
          correctDisplay={phrase}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    case "choice": {
      const { options, correct } = timeOptions(show, api.rng);
      return (
        <ChoiceExercise
          exercise={{ question: "Сколько времени?", options, correct }}
          prompt={face}
          onNext={(ok) => api.next(ok)}
          explain={
            <p className="mt-3 text-sm text-foreground/70">
              {digits} — {phrase}
            </p>
          }
        />
      );
    }
    case "typed":
      return (
        <InputTask
          header="Скажи время словами"
          prompt={
            <div className="flex flex-col items-center">
              {face}
              <p className="mt-2 text-xs font-medium tracking-wide text-accent uppercase">{hint}</p>
            </div>
          }
          autoPlay={false}
          placeholder="kiek valandų…"
          check={(input) => checkTimeAnswer(input, accepted)}
          correctDisplay={phrase}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    case "when":
      return (
        <InputTask
          header="Во сколько? Впиши по-литовски"
          prompt={
            <div className="flex flex-col items-center">
              {face}
              <p className="mt-2 text-xs font-medium tracking-wide text-accent uppercase">
                во сколько? · {digits}
              </p>
            </div>
          }
          autoPlay={false}
          placeholder="kelintą valandą…"
          check={(input) => checkTimeAnswer(input, accepted)}
          correctDisplay={phrase}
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
          placeholder="17:20"
          check={(input) => (checkTimeDigits(input, h, m) ? "correct" : "wrong")}
          correctDisplay={`${digits} — ${phrase}`}
          onNext={(v) => api.next(v === "correct")}
        />
      );
    case "clock":
      return <SetClockTask show={show} api={api} />;
  }
  return null;
}

function WordTask({ show, api }: { show: TimeShow; api: TaskApi }) {
  const item = show.item;
  if (item.kind !== "day" && item.kind !== "often") return null;
  const lt = item.kind === "day" ? item.day.lt : item.word.lt;
  const ru = item.kind === "day" ? item.day.ru : item.word.ru;

  switch (show.mode) {
    case "intro":
      return (
        <WordIntro
          header="Новое слово · повтори по образцу"
          lemma={lt}
          ru={ru}
          audioUrl={api.audioUrl}
          autoPlay={api.autoPlay}
          onNext={(ok) => api.next(ok)}
        />
      );
    case "choice": {
      const { options, correct } = wordTimeOptions(item, "lt", api.rng);
      return (
        <ChoiceExercise
          exercise={{ question: `Как сказать «${ru}»?`, options, correct }}
          onNext={(ok) => api.next(ok)}
        />
      );
    }
    case "meaning": {
      const { options, correct } = wordTimeOptions(item, "ru", api.rng);
      return (
        <ChoiceExercise
          exercise={{ question: `Что значит «${lt}»?`, options, correct }}
          onNext={(ok) => api.next(ok)}
        />
      );
    }
    case "when": {
      if (item.kind !== "day") return null;
      const day = item.day;
      return (
        <InputTask
          header="Впиши по-литовски"
          prompt={
            <div>
              <p className="font-heading text-3xl font-semibold">{day.accRu}</p>
              <p className="mt-2 text-sm text-foreground/60">{day.lt}</p>
            </div>
          }
          autoPlay={false}
          placeholder="kada…"
          check={(input) => checkLtAnswer(input, day.acc, { dictionary: [day.lt, day.acc] })}
          correctDisplay={day.acc}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
    }
    case "typed":
      return (
        <InputTask
          header="Как сказать по-литовски"
          prompt={<p className="font-heading text-3xl font-semibold">{ru}</p>}
          autoPlay={false}
          placeholder="žodis…"
          check={(input) => checkLtAnswer(input, lt)}
          correctDisplay={lt}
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
          check={(input) => checkLtAnswer(input, lt)}
          correctDisplay={`${lt} — ${ru}`}
          onNext={(v) => api.next(v !== "wrong", v === "correct")}
        />
      );
  }
  return null;
}

function PlayButton({ url, autoPlay }: { url: string; autoPlay: boolean }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const play = useCallback(() => {
    audio.current ??= new Audio(url);
    audio.current.pause();
    audio.current.currentTime = 0;
    void audio.current.play().catch(() => {
      // автоплей до первого клика заблокирован — есть кнопка
    });
  }, [url]);
  useEffect(() => {
    if (autoPlay) play();
    const current = audio.current;
    return () => current?.pause();
  }, [autoPlay, play]);
  return (
    <button
      type="button"
      onClick={play}
      className="mt-3 rounded-xl bg-foreground/5 px-4 py-2 text-sm font-medium hover:bg-foreground/10"
    >
      🔊 Ещё раз
    </button>
  );
}

/** Стрелки в начале стоят не на ответе — иначе задание решается без действий. */
function startTime(target: { h: number; m: number }, uid: number): { h: number; m: number } {
  const h = to12(target.h + 4 + (uid % 3));
  const m = (target.m + 20 + (uid % 2) * 15) % 60;
  return h === target.h && m === target.m ? { h: to12(h + 3), m: (m + 25) % 60 } : { h, m };
}

/** Задание «поставь стрелки»: слышишь время — ставишь его на часах. */
function SetClockTask({ show, api }: { show: TimeShow; api: TaskApi }) {
  const target = { h: to12(clockHourOf(show)), m: minutesOf(show) };
  const [clock, setClock] = useState(() => startTime(target, show.uid));
  const [checked, setChecked] = useState(false);
  const ok = clock.h === target.h && clock.m === target.m;
  const phrase = phraseOf(show);

  return (
    <div className="text-center">
      <p className="text-sm text-foreground/70">Поставь стрелки</p>
      <p className="mt-3 font-heading text-2xl font-semibold [overflow-wrap:anywhere]">{phrase}</p>
      {api.audioUrl && <PlayButton url={api.audioUrl} autoPlay={api.autoPlay} />}
      <div className="mt-4">
        <ClockFace
          hours={clock.h}
          minutes={clock.m}
          onChange={(h, m) => setClock({ h, m })}
          disabled={checked}
        />
      </div>
      {checked && (
        <div className={`mt-4 ${ok ? "anim-pop" : "anim-shake"}`}>
          <p className={`font-medium ${ok ? "text-success" : "text-danger"}`}>
            {ok ? "Точно!" : "Неверно"}
          </p>
          {!ok && (
            <p className="mt-2 text-sm text-foreground/70">
              Правильно:{" "}
              <span className="font-medium text-foreground">
                {target.h}:{String(target.m).padStart(2, "0")}
              </span>
            </p>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          if (checked) {
            api.next(ok);
            return;
          }
          setChecked(true);
          if (ok) playCorrectSound();
        }}
        className="mt-6 w-full rounded-xl bg-accent px-4 py-3 font-medium text-accent-ink"
      >
        {checked ? "Дальше" : "Проверить"}
      </button>
    </div>
  );
}
