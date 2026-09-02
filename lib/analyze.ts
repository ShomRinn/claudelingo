import { z } from "zod";
import { LANGS, type LangProfile, type TeachingLang } from "./langs";

export const chapterOutSchema = z.object({
  /** id существующей главы или null для новой */
  id: z.number().int().positive().nullable(),
  title: z.string().min(3),
  grammar: z.array(z.string()).default([]),
  vocab_theme: z.string().nullable().default(null),
  /** откуда тема в ТЕКУЩЕЙ книге, напр. "skyrius 3" / "уроки 5–6"; null, если часть темы не касается */
  source_note: z.string().nullable().default(null),
});

export const analyzeOutSchema = z.object({
  chapters: z.array(chapterOutSchema).min(1),
});

export type AnalyzeOut = z.infer<typeof analyzeOutSchema>;
export type ChapterOut = z.infer<typeof chapterOutSchema>;

export type SourceRef = { bookId: number; note: string };

export type DbChapter = {
  id: number;
  title: string;
  grammar: string[];
  vocab_theme: string | null;
  source_refs: SourceRef[] | null;
  status: "new" | "generated" | "done";
  position: number;
};

export type MergedChapter = {
  id: number | null;
  title: string;
  grammar: string[];
  vocab_theme: string | null;
  source_refs: SourceRef[];
  status: "new" | "generated" | "done";
  position: number;
};

/**
 * Слияние ответа модели с текущими главами. Бросает Error с человекочитаемым
 * текстом — он уходит модели в retry-промпт.
 */
export function mergeChapters(
  existing: DbChapter[],
  out: ChapterOut[],
  bookId: number,
): MergedChapter[] {
  const byId = new Map(existing.map((c) => [c.id, c]));

  const seen = new Set<number>();
  for (const ch of out) {
    if (ch.id === null) continue;
    if (!byId.has(ch.id)) {
      throw new Error(
        `Глава с id=${ch.id} не существует — для новых глав используй id: null`,
      );
    }
    if (seen.has(ch.id)) {
      throw new Error(`Глава с id=${ch.id} встречается дважды`);
    }
    seen.add(ch.id);
  }
  const lost = existing.filter((c) => !seen.has(c.id));
  if (lost.length > 0) {
    throw new Error(
      `Потеряны существующие главы: ${lost.map((c) => `id=${c.id} «${c.title}»`).join(", ")} — верни полный список`,
    );
  }

  return out.map((ch, index) => {
    const prev = ch.id !== null ? byId.get(ch.id)! : null;
    const refs: SourceRef[] = prev?.source_refs ? [...prev.source_refs] : [];
    if (ch.source_note && !refs.some((r) => r.bookId === bookId)) {
      refs.push({ bookId, note: ch.source_note });
    }
    return {
      id: ch.id,
      title: prev?.title ?? ch.title,
      grammar: prev ? [...new Set([...prev.grammar, ...ch.grammar])] : ch.grammar,
      vocab_theme: ch.vocab_theme ?? prev?.vocab_theme ?? null,
      source_refs: refs,
      status: prev?.status ?? "new",
      position: index + 1,
    };
  });
}

/** Достаёт JSON-объект из ответа модели (терпит ```json-заборы и преамбулы). */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) {
    throw new Error("В ответе нет JSON-объекта");
  }
  return JSON.parse(text.slice(start, end + 1));
}

export function buildAnalyzeSystemPrompt(
  lang: LangProfile = LANGS.lt,
  teaching: TeachingLang = "ru",
): string {
  const learner = teaching === "ru" ? "русскоговорящего" : "англоговорящего";
  const tl = teaching === "ru" ? "по-русски" : "по-английски";
  return [
    `Ты — методист ${lang.nameRuGen} языка, строящий программу обучения для взрослого ${learner} ученика с нуля.`,
    "Тебе дают часть учебника (PDF) и текущий список глав программы (JSON). Язык изложения книги может быть любым — определи его сам по тексту.",
    "Твоя задача — вернуть ОБНОВЛЁННЫЙ ПОЛНЫЙ список глав одним JSON-объектом вида {\"chapters\": [...]} и ничего больше.",
    "",
    "Каждая глава: {id, title, grammar, vocab_theme, source_note}.",
    "- id: число существующей главы (сохрани все существующие главы, ни одну не удаляй и не выдумывай новые id) или null для новой главы.",
    `- title: короткое название темы ${tl}.`,
    `- grammar: список грамматических тем ${tl}.`,
    `- vocab_theme: лексическое поле ${tl} (например «дом и аренда жилья») или null.`,
    "- source_note: где тема лежит в ЭТОЙ книге (например «глава 2»), либо null, если эта часть книги темы не касается.",
    "",
    "Правила:",
    "- НЕ копируй текст книги: извлекай только темы, порядок и лексические поля.",
    "- Если тема части совпадает с существующей главой — не создавай дубль, а укажи source_note у существующей.",
    "- Новые темы вставляй в правильное место последовательности (от простого к сложному, следуя порядку книги).",
    "- Одна глава — один вечер занятий, но НЕ мельчи: не заводи главу под каждый предлог или подтему. Мелкие смежные темы объединяй в одну главу. Ориентир: у целого учебника в итоге 25–40 глав.",
    "- Ответ — строго JSON без markdown-заборов и комментариев.",
  ].join("\n");
}

export function buildAnalyzeUserPrompt(args: {
  existing: DbChapter[];
  bookTitle: string;
  part: number;
  parts: number;
}): string {
  const existingJson = JSON.stringify(
    args.existing.map(({ id, title, grammar, vocab_theme }) => ({
      id,
      title,
      grammar,
      vocab_theme,
    })),
  );
  return [
    `Текущие главы программы: ${existingJson}`,
    `Книга: «${args.bookTitle}».`,
    `Это часть ${args.part} из ${args.parts}. Обнови программу по темам этой части.`,
  ].join("\n");
}
