import { describe, expect, it } from "vitest";
import {
  buildDialogueSystemPrompt,
  buildDialogueUserPrompt,
  dialogueContentSchema,
  dialogueVoices,
} from "./dialogue";

const line = (speaker: string, lt = "Labas rytas!", ru = "Доброе утро!") => ({
  speaker,
  lt,
  ru,
});

const question = (correct = 0) => ({
  question: "Где происходит разговор?",
  options: ["в кафе", "дома", "в парке", "в музее"],
  correct,
});

const valid = {
  title: "В кафе",
  lines: [line("Rūta"), line("Tomas"), line("Rūta"), line("Tomas")],
  questions: [question(), question(1)],
};

describe("dialogueContentSchema", () => {
  it("принимает корректный диалог", () => {
    expect(dialogueContentSchema.parse(valid)).toBeTruthy();
  });

  it("режет меньше 4 и больше 6 реплик", () => {
    expect(() =>
      dialogueContentSchema.parse({ ...valid, lines: valid.lines.slice(0, 3) }),
    ).toThrow();
    expect(() =>
      dialogueContentSchema.parse({ ...valid, lines: Array(7).fill(line("Rūta")) }),
    ).toThrow();
  });

  it("вопросов строго 2–3, correct в диапазоне, варианты различны", () => {
    expect(() =>
      dialogueContentSchema.parse({ ...valid, questions: [question()] }),
    ).toThrow();
    expect(() =>
      dialogueContentSchema.parse({ ...valid, questions: [question(), question(4)] }),
    ).toThrow();
    const dupOptions = {
      ...question(),
      options: ["в кафе", "в кафе", "в парке", "дома"],
    };
    expect(() =>
      dialogueContentSchema.parse({ ...valid, questions: [question(), dupOptions] }),
    ).toThrow();
  });
});

describe("dialogueVoices", () => {
  it("первый собеседник — дефолтный голос, второй — voiceB", () => {
    const voices = dialogueVoices(valid.lines, "VOICE_B");
    expect(voices.get("Rūta")).toBeUndefined();
    expect(voices.get("Tomas")).toBe("VOICE_B");
  });

  it("третий и далее — дефолтный голос", () => {
    const voices = dialogueVoices(
      [line("A"), line("B"), line("C")],
      "VOICE_B",
    );
    expect(voices.get("C")).toBeUndefined();
  });
});

describe("промпты", () => {
  it("системный требует 2 собеседников и JSON, пользовательский несёт лексику", () => {
    expect(buildDialogueSystemPrompt()).toContain("4–6 реплик");
    expect(buildDialogueSystemPrompt()).toContain("знаки ударения");
    const user = buildDialogueUserPrompt([{ lt: "kavinė", ru: "кафе" }]);
    expect(user).toContain("kavinė (кафе)");
  });
});
