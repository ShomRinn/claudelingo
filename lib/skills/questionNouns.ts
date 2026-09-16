import { isLearned } from "../learned";
import type { Noun } from "./questions";

type VocabWord = {
  id: number;
  lemma: string;
  ru: string;
  pos?: string | null;
  morphology?: Record<string, string> | null;
  from_lesson?: boolean;
  answers_total?: number | null;
  answers_correct?: number | null;
  correct_streak?: number | null;
};

/** Существительные словаря с формами — материал для окончаний. */
export function nounsFromVocab(words: VocabWord[]): Noun[] {
  return words
    .filter((w) => w.pos === "noun" && w.morphology)
    .map((w) => ({
      id: w.id,
      lemma: w.lemma,
      ru: w.ru,
      forms: w.morphology!,
      known: Boolean(w.from_lesson) || isLearned(w),
    }));
}

export async function loadQuestionNouns(): Promise<Noun[]> {
  const res = await fetch("/api/vocab?full=1");
  if (!res.ok) throw new Error("vocab");
  const body = (await res.json()) as { words: VocabWord[] };
  return nounsFromVocab(body.words);
}
