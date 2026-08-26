import { z } from "zod";

/**
 * Аудирование (шаг 37): короткий диалог из пройденной лексики
 * с вопросами на понимание. Генерация — Sonnet, проверка — Haiku (п.14).
 */

export const dialogueContentSchema = z.object({
  title: z.string().min(3),
  lines: z
    .array(
      z.object({
        speaker: z.string().min(1),
        lt: z.string().min(2),
        ru: z.string().min(2),
      }),
    )
    .min(4)
    .max(6),
  questions: z
    .array(
      z
        .object({
          question: z.string().min(5),
          options: z.array(z.string().min(1)).length(4),
          correct: z.number().int().min(0).max(3),
        })
        .refine((q) => new Set(q.options).size === 4, {
          message: "варианты ответа должны быть различны",
        }),
    )
    .min(2)
    .max(3),
});

export type DialogueContent = z.infer<typeof dialogueContentSchema>;

/**
 * Голоса по репликам: первый заговоривший — основной голос (undefined =
 * env-дефолт), второй — voiceB. Больше двух собеседников не поддерживаем —
 * лишние получают основной голос.
 */
export function dialogueVoices(
  lines: { speaker: string }[],
  voiceB: string,
): Map<string, string | undefined> {
  const voices = new Map<string, string | undefined>();
  for (const line of lines) {
    if (!voices.has(line.speaker)) {
      voices.set(line.speaker, voices.size === 1 ? voiceB : undefined);
    }
  }
  return voices;
}

export function buildDialogueSystemPrompt(): string {
  return [
    "Ты — преподаватель литовского языка для взрослого русскоговорящего ученика (уровень A1).",
    "Составь КОРОТКИЙ бытовой диалог двух людей для аудирования и верни СТРОГО один JSON-объект без markdown-заборов:",
    '{"title": "название по-русски", "lines": [{"speaker": "имя", "lt": "реплика", "ru": "перевод"}], "questions": [{"question": "...", "options": [4 варианта], "correct": индекс}]}',
    "",
    "Требования:",
    "- РОВНО 2 собеседника с литовскими именами; 4–6 реплик суммарно, короткие (до 10 слов).",
    "- Лексика — ТОЛЬКО из списка пройденных слов ученика плюс самые базовые слова (yra, ir, o, taip, ne, labas и т.п.). Никаких слов сильно сложнее списка.",
    "- 2–3 вопроса на ПОНИМАНИЕ услышанного, по-русски; 4 варианта ответа, ровно один верный; ответ должен однозначно следовать из диалога.",
    "- Контекст бытовой, Вильнюс. Диалог оригинальный.",
    "- Литовский грамматически корректный, с обязательной диакритикой букв (ą ę į ų ū č š ž ė).",
    "- НЕ ставь учебные знаки ударения (teñ, knygà) — только стандартная орфография.",
  ].join("\n");
}

export function buildDialogueUserPrompt(vocab: { lt: string; ru: string }[]): string {
  return [
    `Пройденные слова ученика: ${vocab.map((v) => `${v.lt} (${v.ru})`).join(", ")}`,
    "Составь диалог.",
  ].join("\n");
}
